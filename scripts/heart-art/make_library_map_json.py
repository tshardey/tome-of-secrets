"""Turn the map art's map-ring-rooms.json into the page's data file, assets/data/libraryMap.json (no AI, no cost).

  python scripts/heart-art/make_library_map_json.py <folder of map-ring-rooms.json>

The folder also holds the pictures. The art counts in percent of the map, the page in pixels. The script stops, and
writes nothing, if a room's name or wing is not the game's, a room or a picture is missing, or a picture's size is
not its box. It needs pillow. After it, run `node scripts/generate-data.js`. Its test: test_make_library_map_json.py.
"""
import json
import sys
from pathlib import Path

from PIL import Image

DATA = Path(__file__).resolve().parents[2] / "assets" / "data"
IMAGE_BASE = "assets/images/library-map/v1/"
HEART = "heart"
STATES = ("ruined", "restored")
OFF = 0.02  # px a box may be off whole pixels: the art rounds its percentages


def stop(message):
    sys.exit(f"STOPPED, nothing written: {message}")


def tidy(value):
    """Rounded to 0.1, and 847 rather than 847.0."""
    value = round(value, 1)
    return int(value) if value == int(value) else value


def point(at, size):
    return [tidy(at[i] * size[i] / 100) for i in (0, 1)]


def box_px(name, box, size):
    exact = [box["left"] * size[0] / 100, box["top"] * size[1] / 100, box["width"] * size[0] / 100, box["height"] * size[1] / 100]
    whole = [round(v) for v in exact]
    if any(abs(a - b) > OFF for a, b in zip(exact, whole)):
        stop(f"the box of {name} is not whole pixels: {exact}")
    return whole


def by_id(kind, entries):
    found = {e["id"]: e for e in entries}
    if len(found) != len(entries):
        stop(f"a {kind} is listed twice")
    return found


def check_rooms(rooms, dungeon_rooms, wings):
    """The art's rooms are the game's rooms and the Heart, with the same names and wings."""
    wanted = {number: (room["name"], wings[room["wingId"]]["id"]) for number, room in dungeon_rooms.items()}
    hearts = [w for w in wings.values() if w["id"] == "heart-of-library"]
    if len(hearts) != 1:
        stop("wings.json has no heart-of-library, or more than one")
    wanted[HEART] = (hearts[0]["name"], hearts[0]["id"])
    if missing := sorted(set(wanted) - set(rooms)):
        stop(f"the art has no room {', '.join(missing)}")
    if extra := sorted(set(rooms) - set(wanted)):
        stop(f"the game has no room {', '.join(extra)}")
    for number, (name, wing) in wanted.items():
        room = rooms[number]
        if (room["name"], room["wing"]) != (name, wing):
            stop(f"room {number} is {room['name']} in {room['wing']} in the art, but {name} in {wing} in the game")


def halls_of(art):
    """The hallway pieces, in the order the page stacks them: each fades out over its neighbor.

    Art round 3 had only bare outlines, without wings or pictures: then there are none.
    """
    halls = art["halls"]
    if all(isinstance(h, list) for h in halls):
        return {}
    if not all(isinstance(h, dict) for h in halls):
        stop("some hallways are pieces and some are bare outlines")
    return by_id("hallway", halls)


def convert(art, dungeon_rooms, wings):
    size = art["size"]
    rooms = by_id("room", art["rooms"])
    check_rooms(rooms, dungeon_rooms, wings)
    halls = halls_of(art)
    wing_ids = {w["id"] for w in wings.values()}
    for name, hall in halls.items():
        if hall["wing"] not in wing_ids:
            stop(f"{name} belongs to {hall['wing']}, which is no wing")

    def shape(name, piece):
        return {"outline": [point(p, size) for p in piece["polygon"]], "box": box_px(name, piece["box"], size)}

    def room_shape(number):
        return {**shape(f"room {number}", rooms[number]), "center": point(rooms[number]["center"], size)}

    return {
        "imageBase": IMAGE_BASE,
        "size": size,
        "base": Path(art["base"]).stem,
        "heart": room_shape(HEART),
        "rooms": {number: room_shape(number) for number in sorted(dungeon_rooms, key=int)},
        "halls": {name: {"wing": hall["wing"], **shape(name, hall)} for name, hall in halls.items()},
    }


def check_pictures(library_map, folder):
    """Every picture the page will ask for is there, and as large as the place it goes."""
    wanted = {library_map["base"]: library_map["size"]}
    pieces = {f"room-{HEART}": library_map["heart"], **{f"room-{n}": r for n, r in library_map["rooms"].items()}, **library_map["halls"]}
    for name, piece in pieces.items():
        wanted.update({f"{name}-{state}": piece["box"][2:] for state in STATES})
    for name, size in wanted.items():
        file = folder / f"{name}.webp"
        if not file.is_file():
            stop(f"{file.name} is missing")
        with Image.open(file) as im:
            if list(im.size) != size:
                stop(f"{file.name} is {im.size[0]}x{im.size[1]}, but its place is {size[0]}x{size[1]}")


def to_text(library_map):
    """JSON with one line for each outline, box and center."""
    def lines(value, indent):
        if not isinstance(value, dict) or not value:
            return json.dumps(value, ensure_ascii=False)
        pad = " " * (indent + 4)
        inner = ",\n".join(f"{pad}{json.dumps(k)}: {lines(v, indent + 4)}" for k, v in value.items())
        return "{\n" + inner + "\n" + " " * indent + "}"
    return lines(library_map, 0) + "\n"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main(folder, target=DATA / "libraryMap.json"):
    folder = Path(folder)
    library_map = convert(read(folder / "map-ring-rooms.json"), read(DATA / "dungeonRooms.json"), read(DATA / "wings.json"))
    check_pictures(library_map, folder)
    target.write_text(to_text(library_map), encoding="utf-8", newline="\n")
    print(f"Wrote {target}: the Heart, {len(library_map['rooms'])} rooms, {len(library_map['halls'])} hallway pieces")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
