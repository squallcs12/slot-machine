from django.contrib import admin
from django.urls import include, path

from game.views.liveness_view import LivenessView
from game.views.readiness_view import ReadinessView

urlpatterns = [
    path("healthz/", LivenessView.as_view(), name="liveness"),
    path("readyz/", ReadinessView.as_view(), name="readiness"),
    path("admin/", admin.site.urls),
    path("api/", include("game.urls")),
]
