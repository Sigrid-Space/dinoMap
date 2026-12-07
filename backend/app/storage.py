"""JSON persistence for topology layout, manual client/uplink nodes, link descriptions, backgrounds, and custom icons."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict


DEFAULT_STATE: Dict[str, Any] = {
    "backbone_locked": False,
    "node_positions": {},  # node_id -> {"x": float, "y": float}
    "node_overrides": {},  # node_id -> {"label"?: str, "role"?: str, "custom_icon_id"?: str}
    "manual_nodes": [],    # [{"id", "label", "kind": "client"|"uplink", "role": "router"|"switch"|"endpoint", "x", "y", "custom_icon_id"?}]
    "manual_links": [],    # [{"id", "source", "target", "cost_a_to_b", "cost_b_to_a", "description", "in_use", "status"}]
    "link_descriptions": {},  # link_id -> str
    "link_curves": {},        # link_id -> float (perpendicular curve offset)
    "background_images": [],  # [{"id", "name", "data_url", "x", "y", "width", "height", "opacity"}]
    "background_shapes": [],  # [{"id", "type": "rect"|"triangle"|"circle"|"text", "x", "y", "width", "height", "fill", "stroke", "text", "font_size", "bold", "opacity"}]
    "custom_icons": [],       # [{"id", "name", "role": "router"|"switch"|"endpoint", "data_url"}]
}


class TopologyStorage:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.state: Dict[str, Any] = self._load()

    def _load(self) -> Dict[str, Any]:
        if not self.path.exists():
            return json.loads(json.dumps(DEFAULT_STATE))
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            merged = json.loads(json.dumps(DEFAULT_STATE))
            merged.update(data)
            return merged
        except Exception:
            return json.loads(json.dumps(DEFAULT_STATE))

    def save(self) -> None:
        self.path.write_text(json.dumps(self.state, indent=2), encoding="utf-8")

    def get_state(self) -> Dict[str, Any]:
        return self.state

    def update_state(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        for key, value in patch.items():
            if key in DEFAULT_STATE:
                self.state[key] = value
        self.save()
        return self.state
