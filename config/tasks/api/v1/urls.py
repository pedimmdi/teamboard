from django.urls import path
from .attachments import TaskAttachmentListView, TaskAttachmentDetailView
from .gantt import GanttView

from .participation import ChecklistItemView, ChecklistView, TaskFollowView
from .views import (
    BoardListCreateView,
    BoardListBatchView,
    BoardSnapshotView,
    BoardListDetailView,
    BoardListMoveView,
    TaskListCreateView,
    TaskDetailView,
    TaskMoveView,
)


from .reminders import TaskReminderListView, TaskReminderDetailView

app_name = "tasks_api_v1"

urlpatterns = [
    path("board/", BoardSnapshotView.as_view(), name="board-snapshot"),
    path("gantt/", GanttView.as_view(), name="gantt"),
    path("<uuid:task_id>/attachments/", TaskAttachmentListView.as_view(), name="attachments"),
    path("<uuid:task_id>/attachments/<uuid:attachment_id>/", TaskAttachmentDetailView.as_view(), name="attachment"),
    path("<uuid:task_id>/follow/", TaskFollowView.as_view(), name="follow"),
    path("<uuid:task_id>/checklist/", ChecklistView.as_view(), name="checklist"),
    path("<uuid:task_id>/checklist/<uuid:item_id>/", ChecklistItemView.as_view(), name="checklist-item"),
    path("lists/", BoardListCreateView.as_view(), name="board-list-create"),
    path("lists/batch/", BoardListBatchView.as_view(), name="board-list-batch"),
    path("lists/<uuid:list_id>/", BoardListDetailView.as_view(), name="board-list-detail"),
    path("lists/<uuid:list_id>/move/", BoardListMoveView.as_view(), name="board-list-move"),
    path("<uuid:task_id>/reminders/", TaskReminderListView.as_view(), name="reminder-list"),
    path("<uuid:task_id>/reminders/<uuid:reminder_id>/", TaskReminderDetailView.as_view(), name="reminder-detail"),
    path(
        "",
        TaskListCreateView.as_view(),
        name="task-list-create",
    ),
    path(
        "<uuid:task_id>/",
        TaskDetailView.as_view(),
        name="task-detail",
    ),
    path(
        "<uuid:task_id>/move/",
        TaskMoveView.as_view(),
        name="task-move",
    ),
]
