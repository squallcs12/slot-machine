from django.urls import path

from game.views import GameView, SpinView

urlpatterns = [
    path("game/", GameView.as_view(), name="game"),
    path("spin/", SpinView.as_view(), name="spin"),
]
