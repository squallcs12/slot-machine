import logging

from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from game import health

logger = logging.getLogger(__name__)


class ReadinessView(APIView):
    """Readiness probe: 503 while the database or cache is unreachable, so the pod
    is taken out of the Service until it recovers."""

    authentication_classes = ()
    permission_classes = (AllowAny,)

    def get(self, request: Request) -> Response:
        checks = {}
        for name, check in health.CHECKS.items():
            try:
                check()
                checks[name] = "ok"
            except Exception:
                logger.exception("Readiness check failed: %s", name)
                checks[name] = "error"
        ready = all(result == "ok" for result in checks.values())
        return Response(
            {"status": "ok" if ready else "unavailable", "checks": checks},
            status=200 if ready else 503,
        )
