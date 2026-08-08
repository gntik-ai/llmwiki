"""Story S0 tests for the analysis-worker package scaffold."""

from llmwiki_analysis_worker import service_name


def test_exports_stable_service_identity() -> None:
    """The worker package exposes its stable service identity."""
    assert service_name == "analysis-worker"
