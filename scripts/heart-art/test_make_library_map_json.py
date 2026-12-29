"""Tests of make_library_map_json.py, on a hand-written export with pictures made on the spot. Needs pillow only:

  python -B scripts/heart-art/test_make_library_map_json.py
"""
import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image

import make_library_map_json as script

SIZE = [2000, 1000]
ROOMS = script.read(script.DATA / "dungeonRooms.json")
WINGS = script.read(script.DATA / "wings.json")


def piece(left):
    """10% wide and high, a little outside its outline."""
    return {"polygon": [[left + 1, 11], [left + 9, 11], [left + 9.123, 19]], "box": {"left": left, "top": 10, "width": 10, "height": 10}}


def art():
    """An export in the shape of art round 4. The places mean nothing; only the validator looks at overlaps."""
    rooms = [{"id": n, "name": r["name"], "wing": WINGS[r["wingId"]]["id"], "center": [5, 15.004], **piece(0)} for n, r in ROOMS.items()]
    rooms.append({"id": "heart", "name": "Heart of the Library", "wing": "heart-of-library", "center": [50, 15], **piece(45)})
    halls = [{"id": "hall-west", "wing": "innovation-spire", **piece(30)}, {"id": "hall-entrance", "wing": "heart-of-library", **piece(60)}]
    return {"size": SIZE, "base": "map-base.webp", "rooms": rooms, "halls": halls, "doors": []}


class MakeLibraryMapJson(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.target = self.folder / "libraryMap.json"
        self.picture("map-base", SIZE)
        for name in [*(f"room-{n}" for n in ROOMS), "room-heart", "hall-west", "hall-entrance"]:
            for state in ("ruined", "restored"):
                self.picture(f"{name}-{state}", [200, 100])

    def picture(self, name, size):
        Image.new("RGB", size).save(self.folder / f"{name}.webp")

    def run_on(self, data):
        (self.folder / "map-ring-rooms.json").write_text(json.dumps(data), encoding="utf-8")
        script.main(self.folder, self.target)
        return json.loads(self.target.read_text(encoding="utf-8"))

    def assert_stops(self, data, message):
        with self.assertRaisesRegex(SystemExit, message):
            self.run_on(data)
        self.assertFalse(self.target.exists())

    def test_percent_become_pixels(self):
        made = self.run_on(art())
        self.assertEqual(made["heart"], {"outline": [[920, 110], [1080, 110], [1082.5, 190]], "box": [900, 100, 200, 100], "center": [1000, 150]})
        self.assertEqual(made["rooms"]["8"]["center"], [100, 150])
        self.assertEqual(list(made["rooms"]), [str(n) for n in range(1, 22)])
        self.assertEqual([made["imageBase"], made["size"], made["base"]], ["assets/images/library-map/v1/", SIZE, "map-base"])

    def test_hallway_pieces(self):
        halls = self.run_on(art())["halls"]
        self.assertEqual(list(halls), ["hall-west", "hall-entrance"], "the order of the art, which is the order they are stacked in")
        self.assertEqual(halls, {
            "hall-entrance": {"wing": "heart-of-library", "outline": [[1220, 110], [1380, 110], [1382.5, 190]], "box": [1200, 100, 200, 100]},
            "hall-west": {"wing": "innovation-spire", "outline": [[620, 110], [780, 110], [782.5, 190]], "box": [600, 100, 200, 100]},
        })

    def test_the_six_hallways_keep_their_order_and_their_wings(self):
        """Neither the script nor the validator can tell when two hallways have each other's wing."""
        expected = [
            ("hall-north", "scholarly-archives"),
            ("hall-east", "hearts-gallery"),
            ("hall-west", "innovation-spire"),
            ("hall-south-west", "enchanted-realm"),
            ("hall-south-east", "shadow-quarter"),
            ("hall-entrance", "heart-of-library"),
        ]
        halls = []
        for i, (name, wing) in enumerate(expected):
            halls.append({"id": name, "wing": wing, **piece(i * 10), "images": {s: f"{name}-{s}.webp" for s in ("ruined", "restored")}})
            for state in ("ruined", "restored"):
                self.picture(f"{name}-{state}", [200, 100])
        made = self.run_on({**art(), "halls": halls})["halls"]
        self.assertEqual([(name, hall["wing"]) for name, hall in made.items()], expected)
        self.assertEqual([hall["box"][0] for hall in made.values()], [0, 200, 400, 600, 800, 1000])

    def test_the_bare_outlines_of_round_3_are_no_pieces(self):
        self.assertEqual(self.run_on({**art(), "halls": [[[1, 1], [2, 1], [2, 2]]]})["halls"], {})

    def test_the_same_art_gives_the_same_file(self):
        self.run_on(art())
        first = self.target.read_bytes()
        self.run_on(art())
        self.assertEqual(self.target.read_bytes(), first)
        self.assertNotIn(b"\r", first)

    def test_what_stops_it(self):
        def broken(change):
            data = art()
            change(data)
            return data
        room = lambda data, i: data["rooms"][i]  # noqa: E731
        for change, message in [
            (lambda d: d["rooms"].pop(0), "the art has no room 1$"),
            (lambda d: d["rooms"].pop(), "the art has no room heart"),
            (lambda d: room(d, 0).update(id="22"), "the art has no room 1$"),
            (lambda d: d["rooms"].append({**room(d, 0), "id": "22"}), "the game has no room 22"),
            (lambda d: d["rooms"].append(room(d, 0)), "a room is listed twice"),
            (lambda d: room(d, 0).update(name="The Hall of Shouts"), "room 1 is The Hall of Shouts"),
            (lambda d: room(d, 0).update(wing="hearts-gallery"), "room 1 is The Hall of Whispers in hearts-gallery"),
            (lambda d: room(d, 0)["box"].update(left=0.0015), "box of room 1 is not whole pixels"),
            (lambda d: room(d, 0)["box"].update(width=10.05), "room-1-ruined.webp is 200x100, but its place is 201x100"),
            (lambda d: d["halls"][0].update(wing="attic"), "hall-west belongs to attic"),
            (lambda d: d["halls"][0].update(id="hall-attic"), "hall-attic-ruined.webp is missing"),
            (lambda d: d["halls"].append(d["halls"][0]), "a hallway is listed twice"),
            (lambda d: d["halls"].append([[1, 1], [2, 1], [2, 2]]), "some are bare outlines"),
        ]:
            with self.subTest(message):
                self.assert_stops(broken(change), message)

    def test_a_restored_picture_of_the_wrong_size_stops_it(self):
        self.picture("room-3-restored", [199, 100])
        self.assert_stops(art(), "room-3-restored.webp is 199x100")

    def test_a_base_of_the_wrong_size_stops_it(self):
        self.picture("map-base", [1000, 500])
        self.assert_stops(art(), "map-base.webp is 1000x500")


if __name__ == "__main__":
    unittest.main()
