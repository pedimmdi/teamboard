
import django.db.models.deletion
import uuid

from django.conf import settings
from django.db import migrations, models


CREATE_SQL = """
CREATE FUNCTION projects_ai_lock_workspace() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    workspace_key uuid;
BEGIN
    IF TG_TABLE_NAME = 'projects_aiidentity' THEN
        workspace_key := CASE
            WHEN TG_OP = 'DELETE' THEN OLD.workspace_id
            ELSE NEW.workspace_id
        END;
    ELSE
        SELECT workspace_id INTO workspace_key
        FROM projects_project
        WHERE id = CASE
            WHEN TG_OP = 'DELETE' THEN OLD.project_id
            ELSE NEW.project_id
        END;
    END IF;

    PERFORM 1 FROM workspaces_workspace
    WHERE id = workspace_key FOR UPDATE;

    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION projects_ai_validate_membership() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    project_workspace uuid;
    identity_workspace uuid;
BEGIN
    SELECT workspace_id INTO project_workspace
    FROM projects_project
    WHERE id = NEW.project_id;

    SELECT workspace_id INTO identity_workspace
    FROM projects_aiidentity
    WHERE id = NEW.ai_identity_id;

    IF project_workspace IS NULL
       OR identity_workspace IS NULL
       OR project_workspace IS DISTINCT FROM identity_workspace THEN
        RAISE EXCEPTION
            'AI identity and project must belong to the same workspace.'
            USING ERRCODE = '23514',
                  CONSTRAINT = 'project_ai_membership_workspace_match';
    END IF;

    RETURN NEW;
END;
$$;

CREATE FUNCTION projects_ai_prevent_relationship_transfer()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'projects_aiidentity' THEN
        IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN
            RAISE EXCEPTION 'Moving an AI identity is not supported.'
                USING ERRCODE = '23514',
                      CONSTRAINT = 'ai_identity_workspace_immutable';
        END IF;
    ELSE
        IF NEW.project_id IS DISTINCT FROM OLD.project_id
           OR NEW.ai_identity_id IS DISTINCT FROM OLD.ai_identity_id THEN
            RAISE EXCEPTION 'Moving an AI membership is not supported.'
                USING ERRCODE = '23514',
                      CONSTRAINT = 'project_ai_membership_immutable';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER project_ai_identity_lock
BEFORE INSERT OR UPDATE OR DELETE ON projects_aiidentity
FOR EACH ROW EXECUTE FUNCTION projects_ai_lock_workspace();

CREATE TRIGGER project_ai_membership_lock
BEFORE INSERT OR UPDATE OR DELETE ON projects_projectaimembership
FOR EACH ROW EXECUTE FUNCTION projects_ai_lock_workspace();

CREATE TRIGGER project_ai_membership_validate
BEFORE INSERT OR UPDATE ON projects_projectaimembership
FOR EACH ROW EXECUTE FUNCTION projects_ai_validate_membership();

CREATE TRIGGER project_ai_identity_immutable
BEFORE UPDATE OF workspace_id ON projects_aiidentity
FOR EACH ROW EXECUTE FUNCTION projects_ai_prevent_relationship_transfer();

CREATE TRIGGER project_ai_membership_immutable
BEFORE UPDATE OF project_id, ai_identity_id ON projects_projectaimembership
FOR EACH ROW EXECUTE FUNCTION projects_ai_prevent_relationship_transfer();
"""


DROP_SQL = """
DROP TRIGGER IF EXISTS project_ai_membership_immutable
ON projects_projectaimembership;
DROP TRIGGER IF EXISTS project_ai_identity_immutable
ON projects_aiidentity;
DROP TRIGGER IF EXISTS project_ai_membership_validate
ON projects_projectaimembership;
DROP TRIGGER IF EXISTS project_ai_membership_lock
ON projects_projectaimembership;
DROP TRIGGER IF EXISTS project_ai_identity_lock
ON projects_aiidentity;

DROP FUNCTION IF EXISTS projects_ai_prevent_relationship_transfer();
DROP FUNCTION IF EXISTS projects_ai_validate_membership();
DROP FUNCTION IF EXISTS projects_ai_lock_workspace();
"""


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0008_project_avatar"),
        ("workspaces", "0007_workspaceinvitation_code_expires_at"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="AIIdentity",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=150)),
                ("description", models.TextField(blank=True, max_length=5000)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("created_by", models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name="created_ai_identities",
                    to=settings.AUTH_USER_MODEL,
                )),
                ("workspace", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="ai_identities",
                    to="workspaces.workspace",
                )),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="ProjectAIMembership",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("joined_at", models.DateTimeField(auto_now_add=True)),
                ("ai_identity", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="project_memberships",
                    to="projects.aiidentity",
                )),
                ("project", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="ai_memberships",
                    to="projects.project",
                )),
            ],
            options={"ordering": ["joined_at"]},
        ),
        migrations.AddIndex(
            model_name="aiidentity",
            index=models.Index(
                fields=["workspace", "created_at"],
                name="ai_identity_ws_created_idx",
            ),
        ),
        migrations.AddConstraint(
            model_name="projectaimembership",
            constraint=models.UniqueConstraint(
                fields=("project", "ai_identity"),
                name="unique_project_ai_membership",
            ),
        ),
        migrations.RunSQL(CREATE_SQL, DROP_SQL),
    ]
