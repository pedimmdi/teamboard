from collections import defaultdict

from django.db import transaction
from django.db.models import Count, Q
from django.db.models.expressions import RawSQL
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.vary import vary_on_headers
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from website.models import BlogComment
from website.security import LimitedCommentJSONParser
from website.services import get_public_blog_posts

from .serializers import (
    BlogCommentInputSerializer,
    BlogCommentSerializer,
    BlogDiscussionSerializer,
    BlogLikeSerializer,
)


def like_summary(post, user):
    counts = post.likes.aggregate(total=Count("pk"), mine=Count("pk", filter=Q(user_id=user.pk)))
    return {"like_count": counts["total"], "liked": bool(counts["mine"])}


def thread_page(comments, root_ids, post_id):
    """Fetch only this page's descendants, without a query for each reply level."""
    if not root_ids:
        return []
    thread_ids = RawSQL(
        """
        WITH RECURSIVE thread(id) AS (
            SELECT unnest(%s::uuid[])
            UNION
            SELECT child.id FROM website_blogcomment child
            JOIN thread ON child.reply_to_id = thread.id
            WHERE child.post_id = %s AND child.is_visible
        )
        SELECT id FROM thread
        """,
        (root_ids, post_id),
    )
    children = defaultdict(list)
    roots = set(root_ids)
    # Keep roots newest first and show each conversation in reading order.
    for comment in comments.filter(pk__in=thread_ids).order_by("created_at", "id"):
        children[None if comment.pk in roots else comment.reply_to_id].append(comment)
    pending = children[None]
    ordered = []
    while pending:
        comment = pending.pop()
        ordered.append(comment)
        pending.extend(reversed(children.get(comment.pk, ())))
    return ordered


@method_decorator([never_cache, vary_on_headers("Authorization")], name="dispatch")
class BlogDiscussionView(APIView):
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    parser_classes = [LimitedCommentJSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "blog_comment"

    def get_throttles(self):
        if self.request.method in permissions.SAFE_METHODS:
            return []
        return super().get_throttles()

    def get_post(self, slug):
        posts = get_public_blog_posts().only("id")
        # Serialize writes for this article, including concurrent publication changes.
        if self.request.method not in permissions.SAFE_METHODS:
            posts = posts.select_for_update()
        else:
            posts = posts.annotate(comment_count=Count("comments", filter=Q(comments__is_visible=True)))
        return get_object_or_404(posts, slug=slug)


class BlogCommentsView(BlogDiscussionView):
    @extend_schema(
        tags=["Website"], operation_id="website_blog_comments",
        parameters=[OpenApiParameter("page", int, description="Page number, 10 top-level comments plus their replies per page.")],
        responses=BlogDiscussionSerializer,
    )
    def get(self, request, slug):
        """Read visible comments and like totals, with optional viewer-specific flags."""
        post = self.get_post(slug)
        comments = post.comments.filter(is_visible=True).select_related(
            "author__profile", "reply_to__author__profile",
        ).only(
            "id", "post_id", "content", "created_at", "author__id",
            "author__profile__first_name", "author__profile__last_name", "author__profile__avatar",
            "reply_to__id", "reply_to__post_id", "reply_to__is_visible", "reply_to__content",
            "reply_to__author__id", "reply_to__author__profile__first_name", "reply_to__author__profile__last_name",
        )
        paginator = PageNumberPagination()
        paginator.page_size = 10
        # A reply to a removed or moderated comment starts a new visible thread.
        roots = comments.filter(
            Q(reply_to__isnull=True) | Q(reply_to__is_visible=False) | ~Q(reply_to__post_id=post.pk)
        )
        root_ids = paginator.paginate_queryset(roots.values_list("id", flat=True), request)
        page = thread_page(comments, root_ids, post.pk)
        data = BlogCommentSerializer(page, many=True, context={"request": request}).data
        response = paginator.get_paginated_response(data)
        response.data.update(count=post.comment_count, **like_summary(post, request.user))
        return response

    @extend_schema(
        tags=["Website"], operation_id="website_blog_comment_create",
        request=BlogCommentInputSerializer, responses={201: BlogCommentSerializer},
    )
    @transaction.atomic
    def post(self, request, slug):
        """Publish a plain-text comment as the signed-in user."""
        serializer = BlogCommentInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        post = self.get_post(slug)
        # A refresh in another tab can change accounts while a draft is open.
        if serializer.validated_data.get("expected_author", request.user.pk) != request.user.pk:
            return Response({"detail": "The signed-in account has changed."}, status=status.HTTP_409_CONFLICT)
        parent = None
        if parent_id := serializer.validated_data.get("reply_to"):
            # Keep the target visible until the reply is committed, even during moderation.
            parent = post.comments.select_for_update(of=("self",)).filter(
                pk=parent_id, is_visible=True,
            ).first()
            if parent is None:
                raise ValidationError({"reply_to": ["This comment is unavailable."]})
        comment = post.comments.create(
            author=request.user, content=serializer.validated_data["content"], reply_to=parent,
        )
        data = BlogCommentSerializer(comment, context={"request": request}).data
        return Response(data, status=status.HTTP_201_CREATED)


class BlogCommentDeleteView(BlogDiscussionView):
    @extend_schema(tags=["Website"], operation_id="website_blog_comment_delete", responses={204: None})
    @transaction.atomic
    def delete(self, request, slug, comment_id):
        """Remove one of your comments on this article."""
        post = self.get_post(slug)
        get_object_or_404(BlogComment, post=post, author=request.user, pk=comment_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class BlogLikeView(BlogDiscussionView):
    throttle_scope = "blog_like"

    @extend_schema(tags=["Website"], operation_id="website_blog_like", request=None, responses=BlogLikeSerializer)
    @transaction.atomic
    def put(self, request, slug):
        """Like a published article once per account."""
        post = self.get_post(slug)
        post.likes.get_or_create(user=request.user)
        return Response(like_summary(post, request.user))

    @extend_schema(tags=["Website"], operation_id="website_blog_unlike", responses=BlogLikeSerializer)
    @transaction.atomic
    def delete(self, request, slug):
        """Remove your like from a published article."""
        post = self.get_post(slug)
        post.likes.filter(user=request.user).delete()
        return Response(like_summary(post, request.user))
