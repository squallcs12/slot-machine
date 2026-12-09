from django.urls import path

from game.views import GameView, LoginView, LogoutView, MeView, SpinView

urlpatterns = [
    path("game/", GameView.as_view(), name="game"),
    path("spin/", SpinView.as_view(), name="spin"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/logout/", LogoutView.as_view(), name="logout"),
    path("me/", MeView.as_view(), name="me"),
]
