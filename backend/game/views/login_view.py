from django.contrib.auth import authenticate
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from game.serializers.login_serializer import LoginSerializer
from game.sessions import SessionLimitError, open_session
from game.throttles.login_rate_throttle import LoginRateThrottle
from game.views.player_payload import player_payload


class LoginView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (LoginRateThrottle,)

    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(request, **serializer.validated_data)
        if user is None:
            return Response({"detail": "Invalid username or password."}, status=400)
        try:
            session = open_session(user)
        except SessionLimitError as limit:
            return Response({"detail": limit.message}, status=limit.status)
        return Response({"token": session.key, **player_payload(user)})
