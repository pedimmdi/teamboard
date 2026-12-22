
from django.urls import path

from .discussion import BlogCommentDeleteView, BlogCommentsView, BlogLikeView
from .views import (
    BlogCommentAvatarView,
    ContactMessageSubmitView,
    PublicBlogImageView,
    PublicBlogPostDetailView,
    PublicBlogPostListView,
    PublicBlogSitemapView,
    PublicWebsitePolicyView,
)


app_name = "website_api_v1"


urlpatterns = [
    path(
        "contact/",
        ContactMessageSubmitView.as_view(),
        name="contact_submit",
    ),
    path(
        "blog/",
        PublicBlogPostListView.as_view(),
        name="blog_list",
    ),
    path(
        "blog/<str:slug>/",
        PublicBlogPostDetailView.as_view(),
        name="blog_detail",
    ),
    path("blog/<str:slug>/comments/", BlogCommentsView.as_view(), name="blog_comments"),
    path("blog/<str:slug>/comments/<uuid:comment_id>/", BlogCommentDeleteView.as_view(), name="blog_comment_delete"),
    path("blog/<str:slug>/like/", BlogLikeView.as_view(), name="blog_like"),
    path("blog-images/<uuid:image_id>/", PublicBlogImageView.as_view(), name="blog_image"),
    path("blog-avatars/<uuid:comment_id>/", BlogCommentAvatarView.as_view(), name="blog_comment_avatar"),
    path("sitemap/", PublicBlogSitemapView.as_view(), name="blog_sitemap"),
    path("policy/", PublicWebsitePolicyView.as_view(), name="policy"),
]
