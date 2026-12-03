import json
import logging
import traceback
from datetime import datetime, timezone


class ProductionFormatter(logging.Formatter):
    def format(self, record):
        event = {
            "timestamp": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info and record.exc_info[0] is not None:
            error, _, stack = record.exc_info
            event["exception"] = error.__name__
            event["traceback"] = [
                {"file": frame.filename, "line": frame.lineno, "function": frame.name}
                for frame in traceback.extract_tb(stack)
            ]
        return json.dumps(event, ensure_ascii=False)


PRODUCTION_LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": "config.production_logging.ProductionFormatter"}},
    "handlers": {"production": {"class": "logging.StreamHandler", "formatter": "json"}},
    "root": {"handlers": ["production"], "level": "INFO"},
    "loggers": {"django": {"handlers": ["production"], "level": "INFO", "propagate": False}},
}
