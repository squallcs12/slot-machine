from django.urls import path

from game.views.game_view import GameView
from game.views.history_view import HistoryView
from game.views.login_view import LoginView
from game.views.logout_view import LogoutView
from game.views.me_view import MeView
from game.views.spin_view import SpinView

urlpatterns = [
    path("game/", GameView.as_view(), name="game"),
    path("spin/", SpinView.as_view(), name="spin"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/logout/", LogoutView.as_view(), name="logout"),
    path("me/", MeView.as_view(), name="me"),
    path("history/", HistoryView.as_view(), name="history"),
]
