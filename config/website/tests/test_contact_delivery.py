from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone

from background.execution import execute_job
from background.models import BackgroundJob
from website.models import ContactReply
from website.services import create_contact_message, queue_contact_reply


@override_settings(CONTACT_NOTIFY_EMAIL="owner@example.com", CONTACT_SUPPORT_FROM_EMAIL="support@example.com", DEFAULT_FROM_EMAIL="no-reply@example.com")
class ContactDeliveryTests(TestCase):
    def test_notification_and_reply_have_separate_senders(self):
        with self.captureOnCommitCallbacks(execute=True):
            message = create_contact_message(name="Ada", email="visitor@example.com", subject="Help", message="Private request")
            reply_id = uuid4()
            reply_text = "سلام،\nنسخهٔ <draft> آماده است."
            self.assertTrue(queue_contact_reply(message=message, reply_id=reply_id, body=reply_text))
            self.assertFalse(queue_contact_reply(message=message, reply_id=reply_id, body="Duplicate submission."))
        notice, reply = mail.outbox
        self.assertEqual((notice.from_email, notice.to), ("no-reply@example.com", ["owner@example.com"]))
        self.assertNotIn("Private request", notice.body)
        notice_html = notice.alternatives[0].content
        self.assertIn(f'/admin/website/contactmessage/{message.pk}/change/"', notice_html)
        self.assertNotIn("Private request", notice_html)
        self.assertEqual((reply.from_email, reply.to), ("support@example.com", [message.email]))
        self.assertIn(reply_text, reply.body)
        reply_html = reply.alternatives[0].content
        self.assertIn('dir="auto"', reply_html)
        self.assertIn("&lt;draft&gt;", reply_html)
        self.assertIn("<br", reply_html)
        self.assertNotIn("<draft>", reply_html)
        self.assertNotIn("href=", reply_html)
        self.assertNotIn("owner@example.com", reply.message().as_string())
        self.assertEqual(ContactReply.objects.get(pk=reply_id).status, "sent")

    def test_reply_records_retry_and_success_without_duplicate_delivery(self):
        message = create_contact_message(name="Ada", email="visitor@example.com", subject="Help", message="Example")
        reply_id = uuid4()
        queue_contact_reply(message=message, reply_id=reply_id, body="Try again.")
        job = BackgroundJob.objects.get(payload__guard__kind="contact_reply")
        with patch("background.execution.EmailMultiAlternatives.send", side_effect=OSError):
            self.assertEqual(execute_job(job.pk), "retry")
        self.assertEqual(ContactReply.objects.get(pk=reply_id).status, "retrying")
        BackgroundJob.objects.filter(pk=job.pk).update(available_at=timezone.now() - timedelta(seconds=1))
        execute_job(job.pk)
        execute_job(job.pk)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIsNotNone(ContactReply.objects.get(pk=reply_id).sent_at)
