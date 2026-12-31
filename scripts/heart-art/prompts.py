"""Prompts that made the Heart of the Library art, in order. See README.md in this folder.

Rounds 1 and 2 (a plainer style) were dropped, along with a rejected awake cat. Later rounds edit earlier pictures,
so each needs the pictures it names in .superpowers/heart-of-the-library/source/.
"""

# Round 3: dark and light academia. Rounds 1 and 2 looked plain because they asked for plain walls,
# no detail and no light, and copied the simple buff room. These copy the dungeon room cards instead.
# The empty shell supplies only the camera angle, so no old furniture carries over.
# Light is allowed here to judge the mood; it gets removed when the room is split into pieces.
_ACADEMIA_REFS = (
    "The first image shows ONLY the camera angle and room shape: a true isometric diorama with two back walls and a floor. "
    "Keep that angle, size and framing, but replace its plain walls and floor completely. "
    "The other images show ONLY the art style: confident dark ink outlines of varied thickness, a small rich palette, "
    "carved and worn details, and crisp hard-edged shapes of light and shadow. Match that style closely. Do not copy their rooms, people-shaped busts or any lettering. "
)

_ACADEMIA_LAYOUT = (
    "The room is the grand entrance hall of an old magical university library, restored, scholarly, lived-in and inviting. "
    "Left wall, toward the front: tall arched double doors with carved panels and iron hinges. "
    "Right wall, toward the front: a tall built-in bookcase with a carved cornice, a rolling ladder and crowded, uneven books, and next to it a wide wooden card catalog with brass label holders. "
    "Center right of the floor: a heavy carved librarian's desk with a green banker's lamp, an open ledger and an ink bottle. "
    "A brass candle chandelier hangs high above the desk and does not cover the reading booth. "
    "Leave clear floor around each piece of furniture so nothing overlaps, and leave the front corner of the floor open. "
    "Fill the walls with character: carved paneling on the lower half, patterned wallpaper above it, crown molding, and a few framed botanical prints, maps and a small clock. "
    "No people, no animals, no text, no letters, no logos. Plain dark background outside the room. "
)

_BOOTH = (
    "The heart of the picture is a built-in reading booth in the back corner where the two walls meet, facing the viewer, so its whole seat is visible. "
    "{shape} It has a high, button-tufted leather back in a carved wooden frame, a few cushions, a folded blanket and a small round pedestal table with a teacup and a stack of books. "
    "The table is low and set to one side, leaving an open seat in the middle where a reader could sit and be seen. "
    "Above the booth is {window}. "
)

heart_round_3 = {
    "academia-dark-round": {
        "prompt": (
            _ACADEMIA_REFS + _ACADEMIA_LAYOUT
            + _BOOTH.format(
                shape="The booth is a curved half circle.",
                window="a tall pointed gothic window with leaded panes, showing a rainy blue dusk",
            )
            + "Mood: dark academia, late evening, candlelit and secretive. Palette: Dark Walnut, Oxblood leather, Forest Green damask wallpaper, Ink Navy shadows, aged Brass and Candle Amber light. "
            "Deep shadows in the corners, warm pools of amber light around the lamp, the candles and the booth. Dark herringbone wood floor with a worn, richly patterned rug."
        ),
    },
    "academia-light-square": {
        "prompt": (
            _ACADEMIA_REFS + _ACADEMIA_LAYOUT
            + _BOOTH.format(
                shape="The booth is square, an L-shaped bench along both walls with a carved end panel on each side.",
                window="a large round-arched window with leaded panes and a little colored glass, showing sunlit autumn hills",
            )
            + "Mood: light academia, golden late afternoon, airy and studious. Palette: Honey Oak, Cream limestone, Sage Green wallpaper with a fine botanical print, Cognac leather, Dusty Rose and Antique Gold. "
            "Crisp beams of golden sunlight fall from the window across the booth and floor. Honey herringbone wood floor with a faded, richly patterned rug and a little climbing ivy."
        ),
    },
}
for _entry in heart_round_3.values():
    _entry.update(
        model="gemini-nano-banana-3", aspect_ratio="1:1", image_size="2K",
        reference_image=[
            ".superpowers/heart-of-the-library/source/heart-shell.png",
            ".superpowers/heart-of-the-library/source/room-cards/style-study.jpg",
            ".superpowers/heart-of-the-library/source/room-cards/style-alcove.jpg",
        ],
    )


# Round 4: dark look chosen first. Bigger, grander hall with the table in front of the round booth.
# The scale plan (blockout.py) fixes room size and placement. A light version can later be an edit
# of the finished dark room, so both themes share one layout and the game needs only one set of positions.
heart_round_4 = {
    "academia-dark-grand": {
        "prompt": (
            "The first image is a rough scale plan. Follow its isometric camera, framing, room size, and the position and size of every object exactly. "
            "Its flat blocks are only placeholders: redraw every one as finished, richly detailed art. "
            "The second image shows the art style, mood, colors and materials to use. Do not copy its smaller room or its larger furniture. "
            "The scene is the grand entrance hall of an old magical university library: a soaring, cathedral-like room. "
            "The furniture is human-sized, so the walls, doors, window, bookcase and chandelier tower over it. Do not enlarge the furniture. "
            "Left wall: monumental arched double doors with gothic carving, a deep carved stone surround and iron hinges, more than twice a person's height. "
            "Back corner: a very tall gothic window with stone tracery and leaded panes, showing a rainy blue dusk. "
            "Below the window: the built-in curved reading booth, facing the viewer, with a button-tufted Oxblood leather back and seat, a carved wooden frame, a few cushions and a folded blanket. "
            "A small round pedestal table with a teacup and two books stands in front of the middle of the booth, low enough that a reader sitting behind it would be clearly visible. "
            "Right wall: a waist-high wooden card catalog with brass label holders, then a clear gap, then a towering carved bookcase packed with uneven books, with a tall rolling ladder. "
            "On the floor: a heavy carved librarian's desk with a green banker's lamp, an open ledger and an ink bottle, and a large, richly patterned rug with nothing standing on it. "
            "Hanging from far above: an enormous two-tier brass chandelier with many lit candles and strands of crystal drops, the grandest object in the room. It does not cover the window or the booth. "
            "Walls: carved Dark Walnut paneling at the bottom, Forest Green damask wallpaper rising high above it, slim carved wooden pilasters that lead the eye upward, and a deep carved cornice. "
            "A few small framed maps and botanical prints. Dark herringbone wood floor. "
            "Mood: dark academia, late evening, candlelit, secretive and awe-inspiring but cozy in the booth. "
            "Palette: Dark Walnut, Oxblood, Forest Green, Ink Navy, aged Brass and Candle Amber. "
            "Confident dark ink outlines and crisp shapes of light and shadow. Keep clear floor between all furniture. "
            "No people, no animals, no readable text, no logos. Plain dark navy background outside the room."
        ),
        "reference_image": [
            ".superpowers/heart-of-the-library/source/blockout-grand.png",
            ".superpowers/heart-of-the-library/source/academia-dark-round.png",
        ],
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    },
}


# Round 5: three edits of the grand dark room. They only work if nothing moves, so each says so first.
_KEEP_STILL = (
    "Edit the reference image. This is one frame of a before-and-after game, so the camera, framing, room shape and the position, size and outline "
    "of everything that remains must match the reference exactly. Same art style and line weight. No people, no animals, no readable text. "
)

heart_round_5 = {
    # Every repairable object stays, damaged, in its own spot (last time the reading nook vanished and had no "before").
    "grand-dark-rundown": (
        _KEEP_STILL
        + "Show the same hall abandoned for decades, before restoration. Every object is still there in its place, but neglected: "
        "The double doors are weathered and boarded shut with two crossed planks. "
        "The booth's leather is faded, torn and dusty with stuffing showing, one cushion is left, and its small table is cracked, with no cup or books. "
        "The card catalog is missing several drawers, leaving dark gaps. The bookcase is mostly empty, with a few dusty books, and its ladder has missing rungs. "
        "The librarian's desk is broken, its right end collapsed, with the lamp unlit and the candles, ledger and ink gone. "
        "The chandelier is tarnished and unlit, with missing candles and broken crystal strands, still hanging straight in the same place. "
        "The rug is threadbare and gray with dust. The wallpaper is faded and peeling in places, the picture frames hang crooked, and one window pane is cracked. "
        "Cobwebs in the upper corners and loose papers on the floor. Cold, dim blue-gray light and no warm glow anywhere. "
        "Melancholy but hopeful, not scary."
    ),
    # Background every other piece sits on.
    "grand-dark-shell": (
        _KEEP_STILL
        + "Show the same restored hall completely empty. Remove the double doors and their stone surround, the reading booth, the small table, the card catalog, "
        "the bookcase, the ladder, the desk, the rug, the chandelier and its chain, and every picture frame, along with their shadows. "
        "Continue the wallpaper, paneling, pilasters, cornice and herringbone floor naturally where they stood. "
        "Keep the tall gothic window, the pilasters, the paneling and the cornice exactly as they are. "
        "Use soft, even light with no glow or pools of light on the walls or floor."
    ),
    # Second theme on the same layout.
    "grand-light": (
        _KEEP_STILL
        + "Repaint the same hall as light academia on a golden late afternoon. Do not move, resize, add or remove any object; change only colors, materials, light and the view outside. "
        "Honey Oak wood instead of dark walnut, a Cream limestone door surround, Sage Green wallpaper with the same pattern, Cognac leather on the booth, "
        "a faded Dusty Rose and Sage rug, and polished Antique Gold on the chandelier. "
        "Through the window: sunlit autumn hills instead of rain. Crisp golden sunlight fills the room, airy, warm and studious. "
        "Warm dark brown background outside the room."
    ),
}
heart_round_5 = {
    _name: {
        "prompt": _text, "reference_image": ".superpowers/heart-of-the-library/source/academia-dark-grand.png",
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    }
    for _name, _text in heart_round_5.items()
}


# Always state a skin tone in a prompt with a person: this one did not, so the model picked white.
# The six tones now come from export_figures.py.
# Round 6: the reader and the Tome-Bound Cat, drawn straight into the booth close-up so their size, light and shadows fit.
# Only the new figures get cut out and laid over the hall, so nothing else may move and the figures must not touch each other.
_ADD_ONLY = (
    "Edit the first image, a close-up of a reading booth. Only add what is described below. The camera, framing, furniture, cushions, blanket, table, teacup, books, "
    "walls, floor and lighting must stay exactly as they are, in the same positions. "
    "Draw the additions in the same hand as the room: confident dark ink outlines of the same weight, crisp two-tone shadows, softly textured color, "
    "and the same warm candlelight from the chandelier at the upper right, with small contact shadows where they rest. "
)
_CAT = (
    "The cat is the one in the second image: a small, round-headed, sleek blue-black cat with pale inner ears and a wrapped brown and teal collar with an oval stone. "
    "Copy the cat only, not its pile of books or its background. It is the size of a real house cat compared with the booth. "
)

heart_round_6 = {
    # Shown while a sprint runs. Reader and cat are separate layers, so there has to be booth visible between them.
    "booth-reader-reading": {
        "prompt": (
            _ADD_ONLY
            + "Add one adult reader sitting in the open middle of the booth seat, behind the small table, facing the viewer and turned slightly to the left. "
            "The reader is absorbed in a large open book held in both hands at chest height, head bowed toward the page, shoulders relaxed, leaning back into the leather. "
            "They wear a soft, roomy cream wool cloak with a draped dusty-blue collar and one wooden button, cut like the cloak in the third image but plain, without its pictures or striped borders. "
            "The hood is up and shades the face, so only a hint of a calm, lowered face shows; no hair is visible and the reader could be anyone. "
            "Dark trousers and brown lace-up boots, feet resting on the floor, partly hidden behind the table. "
            "Realistic human proportions, not a child and not a cartoon mascot; the top of the hood is just below the top edge of the leather back. "
            + _CAT
            + "The cat is asleep, curled into a tight ball on top of the folded plaid blanket at the right end of the seat, eyes closed, tail wrapped around its paws. "
            "Leave a clear strip of red leather between the reader and the cat; they do not touch or overlap. The reader does not cover the cushions. "
            "No other people or animals, no readable text."
        ),
        "reference_image": [
            ".superpowers/heart-of-the-library/source/booth-closeup-dark.png",
            ".superpowers/heart-of-the-library/source/ref-tome-bound-cat.png",
            ".superpowers/heart-of-the-library/source/ref-story-weaver-cloak.png",
        ],
    },
}
for _entry in heart_round_6.values():
    _entry.update(model="gemini-nano-banana-3", aspect_ratio="1:1", image_size="2K")


# Round 7: the awake cat again. Copying the Tome-Bound Cat card made it too big and too anime, so this one copies
# the sleeping cat, which was drawn in the room's own style. It wakes up where it sleeps, so the two pictures can swap.
heart_round_7 = {
    "booth-cat-awake-2": {
        "prompt": (
            _ADD_ONLY
            + "Add only the cat from the second image, at the same size, in the same place on the folded plaid blanket, with the same charcoal gray coat, "
            "thin collar, line work and muted shading. In the first image the cat has just woken: it lies like a loaf with its front paws tucked under its chest, "
            "head raised, ears up, looking calmly toward the middle of the booth. "
            "It is a natural, realistically proportioned adult cat with a small head, a defined muzzle and small, half-closed amber eyes with narrow pupils. "
            "Quiet, dignified and a little aloof, like an old library cat in a vintage storybook engraving. "
            "Not cute, not anime, not a cartoon mascot: no big round eyes, no oversized head, no glossy highlights, no pale rim light around the cat. "
            "Do not add the reader from the second image. The rest of the booth stays empty. No people, no other animals, no readable text."
        ),
        "reference_image": [
            ".superpowers/heart-of-the-library/source/booth-closeup-dark.png",
            ".superpowers/heart-of-the-library/source/booth-reader-reading.png",
        ],
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    },
}


# Round 8: the four atmospheres, plus a chandelier that is really broken before its repair.
# All four atmospheres fit in one picture because they stand apart; each is cut out and shown only when chosen.
heart_round_8 = {
    "booth-atmospheres": {
        "prompt": (
            _ADD_ONLY
            + "Add these four things, each clearly separate, not touching each other. They are antiques that have always belonged in this old university library. "
            "1. At the far left, on the floor in front of the wooden pilaster and left of the booth: a small black cast-iron wood stove on short curved legs, about as tall as the booth's armrest, "
            "with fine gothic tracery on its door, a fire glowing amber behind the door's small panes, a few split logs beside it, and a short stovepipe that bends back into the wall paneling. "
            "It stands fully inside the picture and does not cover the booth or the framed pictures. "
            "2. On the stone window sill: two small groups of beeswax candles, one at the left end and one at the right end, three in each, different heights, with dripped wax, in simple tarnished brass holders, "
            "each with a small lit flame. Leave the middle of the sill empty. "
            "3. On the round table, near its front edge between the teacup and the books: one small, squat, dark brown glazed teapot with a sprig of dried lavender lying beside it. "
            "The teacup and the books stay where they are. "
            "4. On the open floor to the right of the round table, in front of the right end of the booth: a slim, dark wooden pedestal stand, as high as the round table, holding a small antique gramophone "
            "with a dark walnut case, a black record and a fluted, aged brass horn that opens toward the booth. It stays clear of the round table, the card catalog and the desk lamp. "
            "Keep the new light close to each flame; do not brighten the walls, floor or booth. No steam, no smoke, no music notes. "
            "Everything is realistic in size compared with the booth. No people, no animals, no readable text."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/booth-closeup-dark.png",
    },
    "chandelier-broken": {
        "prompt": (
            _KEEP_STILL
            + "Change only the chandelier; everything else stays exactly as it is, including the wallpaper, cobwebs in the corners, window, booth and bookcase. "
            "The chandelier is a sad wreck that nobody has touched in decades. It still hangs from the same chain at the same place and is the same size, "
            "but its large lower ring has come loose on the right and sags at a clear slant, with two of its support chains snapped and dangling. "
            "The brass is almost black with tarnish, with patches of green verdigris and no golden shine. "
            "Most of the candles are gone, leaving empty cups with old wax; only four burnt-down, crooked stubs are left, all unlit. "
            "Most of the crystal strands are missing; a few broken ones hang loose, their drops gray with dust. "
            "Thick, dusty cobwebs stretch between the rings. It does not touch the bookcase or cover the booth or the window. No light, no glow."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/grand-dark-rundown.png",
    },
}
for _entry in heart_round_8.values():
    _entry.update(model="gemini-nano-banana-3", aspect_ratio="1:1", image_size="2K")


# Round 9: the grand entrance moves toward the viewer and a built-in fireplace takes its place beside the booth.
# plan-fireplace.png (from a rough code sketch) is the real room with flat shapes where the new things go.
# This picture comes first; the run-down, light and burning-fire versions are edits of it once it is approved.
heart_round_9 = {
    "hall-fireplace": {
        "prompt": (
            "Edit the reference image, a finished game room in which the left wall is only a rough plan. The camera, framing, room shape and the position, size and outline of "
            "everything outside the left wall must match the reference exactly. Same art style, ink line weight, palette and candlelight. "
            "On the left wall, keep the arched double doors exactly where and as large as they are now, and tidy the wallpaper, paneling and floor around them so they look original. "
            "Replace the flat gray block with a finished fireplace built into the wall, in the same position and at the same size: "
            "a Victorian mantelpiece of carved wood painted soft black, with scrolled, acanthus-carved sides, a gently curved apron with a carved shell ornament in the middle, "
            "touches of worn antique gold on the carving, and a deep molded shelf. Inside it, an arched cast-iron firebox with fine relief patterns and a low iron grate. "
            "The hearth is cold: split logs are stacked neatly on the grate, with no fire, no embers and no glow. "
            "Replace the flat checkered shape with a low hearth of black and cream patterned encaustic tiles, flush with the floor, same outline. "
            "Replace the flat oval with a tall oval mirror in an ornate carved gilt frame, same position and size, its glass showing only a soft, dim reflection of green wallpaper. "
            "On the mantel shelf: two slim brass candlesticks with unlit candles, a small white marble bust of a veiled figure, and a few old books. Nothing else on this wall. "
            "Dark academia: moody, elegant, collected over a century. No people, no animals, no readable text."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/plan-fireplace.png",
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    },
}


# Round 10: the other three versions of the fireplace room. The guides (see README.md) are the finished older rooms with the
# new left wall pasted in, so only that wall needs work and everything else must stay put.
_LEFT_WALL = (
    "Edit the first image, a game room in which only the left wall and the floor right beside it are unfinished: they were pasted in from another version of the room and do not match yet. "
    "Everything outside the left wall must stay exactly as it is, and on the left wall the doors, the fireplace, the hearth and the mirror must keep their exact position, size and outline. "
    "Same art style and ink line weight. No people, no animals, no readable text. "
)
heart_round_10 = {
    "hall-fireplace-rundown": {
        "prompt": (
            _LEFT_WALL
            + "Age the left wall so it matches the rest of this abandoned hall. The doors stay weathered and boarded shut. "
            "The wallpaper is faded, stained and peeling, with bare plaster showing in a few places and a cobweb in the upper corner. "
            "The fireplace is ruined and long cold: the black paint is chipped and gray with dust, its gold is gone, one end of the mantel shelf is broken off and lies in pieces on the hearth, "
            "the carved shell is cracked, soot streaks climb the front, the iron grate is rusted and collapsed, and the firebox is empty except for old ash. No logs, no fire, no glow. "
            "Several hearth tiles are cracked, loose or missing. The mantel shelf is bare except for dust, a cobweb and one toppled candlestick: remove the bust, the books and the candles. "
            "The mirror still hangs in the same place, its gilding dull and chipped, its glass clouded and cracked across. "
            "The floor along the wall is the same dusty gray-brown herringbone as the rest of the room, with a little fallen plaster. Cold, dim light."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/plan-fireplace-rundown.png",
    },
    "hall-fireplace-light": {
        "prompt": (
            _LEFT_WALL
            + "Repaint the left wall as light academia so it matches the rest of this golden afternoon room: exactly the same sage green wallpaper color and brightness as the walls beside the window, "
            "honey oak paneling and floor. The doors stay honey oak in cream limestone. "
            "The fireplace has the same carved shape, but in warm cream marble with soft honey veins and thin antique gold details, and keeps its black cast-iron firebox with the cold, unlit logs. "
            "The hearth tiles are cream and muted sage in the same pattern. The mirror keeps its gilt frame, bright and warm, its glass softly reflecting pale green wallpaper. "
            "The bust, the books and the two unlit candlesticks stay on the shelf. No fire. Warm, airy sunlight, no dark or bluish patches."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/plan-fireplace-light.png",
    },
    "fireplace-lit": {
        "prompt": (
            "Edit the reference image, a close-up of a fireplace in a game room. The camera, framing and every object must stay exactly as they are, in the same positions. Same art style and ink line weight. "
            "Change only the inside of the iron firebox: the same stacked logs are now burning with a lively but cozy fire, with layered amber, orange and pale yellow flames in crisp, clean shapes "
            "and glowing red embers in the grate. The flames stay inside the arch and do not reach past it. The iron back of the firebox glows warm orange. "
            "Do not add light to the mantel, the tiles, the wall or the floor. No smoke, no sparks outside the firebox. No people, no animals, no readable text."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/fireplace-closeup.png",
    },
}
for _entry in heart_round_10.values():
    _entry.update(model="gemini-nano-banana-3", aspect_ratio="1:1", image_size="2K")


# Round 11: the other four atmospheres and three item stickers. nook-closeup.png is the 975 px square at (443, 530) of
# hall-fireplace-clean.png (what the reading camera shows), enlarged to 2048; export_nook_props.py makes it.
# The reader, cat, fire, candles, teapot and gramophone are separate layers, so the prompts keep their places empty.
_NOOK_ONLY = (
    "Edit the reference image, a close-up of a reading nook in an old university library. Only add what is described below. The camera, framing, furniture, fireplace, mirror, cushions, blanket, "
    "tables, teacup, books, pictures, window, chandelier, desk, rug, walls, floor and lighting must stay exactly as they are, in the same positions. "
    "Draw the additions in the same hand as the room: confident dark ink outlines of the same weight, crisp two-tone shadows, softly textured, muted color, the same high three-quarter camera angle, "
    "and the same warm candlelight from the chandelier at the upper right, with small contact shadows where they rest. "
    "They are antiques that have always belonged in this library, realistic in size compared with the booth and the round table. "
    "Matte, worn surfaces: no glossy highlights, no glow, no anime, not a cartoon. No people, no live animals unless described, no readable text. "
    "Each addition is clearly separate: they do not touch each other or cover the booth seat, the hearth tiles, the round table, the rug or the desk. "
)
heart_round_11 = {
    "nook-atmospheres": {
        "prompt": (
            _NOOK_ONLY
            + "Add these four things. "
            "1. A Victorian housekeeper's cleaning set, on the floor against the outer left side of the booth, just right of the hearth tiles: an old broom of bound straw with a wooden handle, "
            "leaning upright against the booth's carved end panel, and beside its foot a small open wooden box with a carrying handle, holding a feather duster and a folded linen cloth. "
            "2. On the open floor at the lower left, in front of the hearth and well clear of its tiles: a large, lush Boston fern in an aged terracotta pot, "
            "with a smaller ivy in a mossy clay pot close beside it. Together they are about as tall as the round table. "
            "3. On the open floor to the right of the round table's foot, left of the desk: a worn brown leather travelling case with brass corners and two straps, standing upright, "
            "with a rolled map tied to its top and a wooden walking stick leaning on it. It is about half as tall as the round table and stays clear of the desk. "
            "4. On the open floor to the left of the round table: a low, round, overstuffed footstool in deep-buttoned dusty blue velvet on short turned wooden feet, very plump and soft, "
            "with a fat cream feather pillow and a loosely draped cream knitted throw on top. It is lower than the round table's top."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/nook-closeup.png",
    },
    "nook-items": {
        "prompt": (
            _NOOK_ONLY
            + "Add these three things. "
            "1. On the middle of the stone window sill: a small, old garden gnome statue of weathered, hand-painted stone, about as tall as the sill's candles would be, a quarter of the height of the booth's back. "
            "He has a tall, soft teal hood, a long white beard, a faded blue coat and brown boots, and holds a tiny clay pot with a green seedling. The paint is chipped and faded and there is a little moss on his base. "
            "He is a carved statue with small, simple eyes, not a living mascot. "
            "2. Resting flat on the glass of the right-hand window pane, in its upper half: one large, pale moth with its wings spread, cream forewings with a small round dusty blue spot on each, slate blue hindwings, "
            "a furry body and feathery antennae. Drawn like an old natural history plate, about as wide as a hand's span, with no glow and no big eyes. "
            "3. On the green wallpaper of the left wall, high above the oval mirror and clear of it, left of the tall wooden pilaster: one small oil painting in a heavy, ornately carved antique gilt frame, "
            "hung flat on that wall and drawn in the same slanted perspective as the wall and the framed maps. It shows a mountain valley with blue peaks, a green meadow and a winding stream, in muted, aged oil colors."
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/nook-closeup.png",
    },
}
for _entry in heart_round_11.values():
    _entry.update(model="gemini-nano-banana-3", aspect_ratio="1:1", image_size="2K")


# Round 12: an armchair instead of the footstool, a plainer gnome and a smaller moth. nook-furnished.png is nook-closeup.png
# with the reader, the cat and the other props already in place (export_nook_props.py --furnished), so the new things find their own room.
# Used: the armchair and the moth. REJECTED by the maintainer: the stone gnome, who prefers the round 11 one. Its prompt stays as a record.
_FURNISHED_ONLY = (
    "Edit the reference image, a close-up of a reading nook in an old university library. Only add what is described below. The camera, framing, reader, cat, furniture, fireplace, fire, candles, plants, "
    "broom, suitcase, gramophone, pictures, window, chandelier, desk, lamp, rug, walls, floor and lighting must stay exactly as they are, in the same positions. "
    "Draw the additions in the same hand as the room: confident dark ink outlines of the same weight, crisp two-tone shadows, softly textured, muted color, the same high three-quarter camera angle, "
    "and the same warm candlelight from the chandelier at the upper right, with small contact shadows where they rest. "
    "Matte, worn surfaces: no glossy highlights, no anime, not a cartoon. No new people or live animals unless described, no readable text. "
    "Each addition stands clear of everything else in the picture and covers nothing except bare floor, unless described. "
)
heart_round_12 = {
    "nook-redone": {
        "prompt": (
            _FURNISHED_ONLY
            + "Add these three things. "
            "1. On the open wooden floor to the left of the round table, between the potted fern and the table's foot: one deep, overstuffed Victorian armchair, the comfiest seat in the hall. "
            "It is a real, full-size armchair for an adult: as wide as the fireplace opening and mantel sides together, its back about as tall as the reader is from hood to knee. "
            "It is seen from the front in three-quarter view, turned to face the lower left, so its plump seat, both rolled arms and the inside of its back are visible. "
            "Worn forest green velvet, buttoned back, sagging seat cushion, rubbed and faded arms, short turned walnut legs with small brass casters. "
            "A plump cream pillow leans in one corner and an oatmeal knitted throw hangs over one arm. "
            "It does not touch the hearth tiles, the wooden cleaning box, the plants, the round table or the suitcase. "
            "2. On the open floor in front of the right end of the card catalog, between the catalog and the desk, near the right edge but fully inside the picture: "
            "one small antique garden statue of a gnome, as tall as two of the catalog's drawers. It is a carved gray-brown sandstone figure from an old estate garden, all stone, "
            "with only traces of faded teal paint left in the folds of the hood and faded ochre on the coat. "
            "A lean old man with natural adult proportions, a narrow, solemn, weathered face with closed or shadowed eyes, a long carved beard, a pointed hood and a long belted coat, hands resting on the handle of a spade. "
            "Chipped edges, a missing hood tip, lichen, a plain square plinth. Dignified, like a church carving; no big eyes, no rosy cheeks, no smile, no round belly, no big head. "
            "3. Resting on the green glass shade of the desk lamp, near its upper left end: one unusual moth, about half as wide as the lampshade is long, seen in the same angle as the shade, clinging to it with its wings half open. "
            "Cream forewings with fine brown veins and one small dusty blue spot each, slate blue hindwings, a furry body and feathery antennae, drawn like an old natural history plate. "
            "A very faint dusting of pale gold light right around its wings only; it does not light the lamp, the desk or the floor. "
        ),
        "reference_image": ".superpowers/heart-of-the-library/source/nook-furnished.png",
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    },
}


# Round 13: the armchair turned toward the round table. Words alone are unreliable for an angle, so sketch_chair.py draws it as
# solid blocks on chair-closeup.png first (chair-plan-30/45/60.png); chair-swatch.png shows only the materials.
# Given the whole finished chair instead, the model copied its old angle and ignored the blocks (one picture wasted).
_CHAIR_FROM_PLAN = (
    "The first image is a close-up of a reading nook in an old university library, with a rough green block model of an armchair standing on the floor. The second image is only a swatch of the materials: green velvet, cream pillow, knitted throw. "
    "Redraw the first image with the block model replaced by the finished, drawn armchair in those materials. "
    "The block model shows exactly where the chair stands, how large it is and which way it is turned: keep its position, size, silhouette and direction. {angle} "
    "It is a deep, worn, forest green velvet Victorian wingback with a buttoned inner back, rolled arms, a sagging seat cushion, rubbed and faded patches, and short turned walnut legs with small brass casters. "
    "The plump cream pillow leans against the inner back, where it can be seen, and the oatmeal knitted throw hangs over the {arm} arm, its fringe reaching down. "
    "Draw it in the same hand as the room: confident dark ink outlines of the same weight, crisp two-tone shadows, softly textured, muted color, the same high three-quarter camera angle, warm candlelight from the upper right, "
    "and a soft contact shadow on the floor under it. Matte, worn velvet: no glossy highlights, no gray outlines, no flat block faces left over. "
    "Everything else in the first image must stay exactly as it is, in the same position: camera, framing, reader, cat, booth, round table, teacup, teapot, books, fireplace, fire, hearth tiles, broom, box, plants, suitcase, gramophone, desk, lamp, rug and floor. Add nothing else."
)
_CHAIR_ANGLES = {
    30: ("The chair faces the right side of the picture and slightly toward the viewer, as if angled to join the round table. We see the outside of its near arm and near wing, the front of the seat at the right, "
         "and, past the near arm, the seat cushion, the far arm and the buttoned inside of the back.", "far"),
    45: ("The chair faces the right side of the picture, toward the foot of the round table, almost in profile. We see the outside of its near arm and near wing broadside, a narrow strip of the front of the seat at the right, "
         "and, looking down over the near arm, the seat cushion, the inside of the far arm and a slice of the buttoned inside of the back.", "near"),
    60: ("The chair faces the round table and the reader, to the right and slightly away from the viewer. We see the outside of its near arm and near wing broadside, a narrow edge of the plain outside of the back at the left, "
         "and, looking down over the near arm, the seat cushion and the inside of the far arm. The front of the seat is hidden.", "near"),
}
heart_round_13 = {
    f"chair-turned-{turn}": {
        "prompt": _CHAIR_FROM_PLAN.format(angle=angle, arm=arm),
        "reference_image": [f".superpowers/heart-of-the-library/source/chair-plan-{turn}.png", ".superpowers/heart-of-the-library/source/chair-swatch.png"],
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    }
    for turn, (angle, arm) in _CHAIR_ANGLES.items()
}


# Round 14: the whole library as a top-down map, four styles over one layout. sketch_map.py draws the layout first (map-plan.png).
# The rooms are described by place, because the picture may hold no names. Only the style changes between candidates.
_MAP_DIR = ".superpowers/heart-of-the-library/map/"
_MAP_PLAN = (
    "The first image is a rough block plan of a magical library, seen from straight above. Redraw it as a finished map. "
    "Strictly top-down orthographic view, like a tabletop dungeon map: the camera looks straight down, no perspective, no isometric angle, no tilted rooms. "
    "Every wall shows only its top, as a band of even thickness; no wall faces are visible. All furniture is seen from directly above. "
    "Follow the plan exactly: the position, size and outline of all 22 rooms, the wall between each pair of rooms, and every doorway stay where they are. "
    "Every room is a closed shape with its own complete wall. No room overlaps another, nothing crosses a wall, nothing is added between the rooms. "
    "The flat blocks are only placeholders: redraw each one as a finished object in the same place, large and simple enough to be known at a glance when the map is very small. "
)
_MAP_ROOMS = (
    "The rooms, all restored, tidy and lived in: "
    "CENTER, the largest room, an eight-sided grand entrance hall: a ring-shaped librarian's desk on a round burgundy rug, a grand staircase at the upper left, bookcases along the slanted walls, armchairs. "
    "TOP ROW, a scholarly wing with stone and walnut floors, from left to right: a square room filled by a stone labyrinth with a lectern in its middle; "
    "a writer's study with a big desk, manuscript pages, quill, candle and bookcase; "
    "a tall picture gallery with gilt-framed paintings along its walls, marble statues on plinths and a long red carpet; "
    "a round-ended alcove with marble busts along the curved wall and a round table of scrolls. "
    "RIGHT, a romantic wing in rose and gold: at the top right corner a walled garden with lawn, trees, flowers, a path and a round fountain; "
    "below it on the left a ballroom with a polished parquet dance floor and a star inlaid under a great chandelier; "
    "on its right a small theater with a wooden stage, red velvet curtains and rows of seats; "
    "under them a tearoom with six small round tables with white cloths, teapots and chairs. "
    "LEFT, a wing of invention in slate blue and brass: a large round observatory with one huge brass telescope on a floor of stars; "
    "a laboratory with benches of colored flasks and copper tubes; "
    "a clockwork chamber with big meshed brass gears around a clock face; "
    "a small eight-sided star archive with a glowing violet star chart in the floor. "
    "BOTTOM LEFT, an enchanted wing in violet and teal: a cave-like room of three glowing turquoise pools with mossy stones; "
    "a very long corridor with many differently colored doors along both sides and a violet runner; "
    "a round apothecary with a counter, bottles, a mortar and bunches of herbs; "
    "a throne room with a golden throne on a round dais, a violet carpet and four crystals. "
    "BOTTOM RIGHT, a shadowy wing in charcoal and dark red: a long hall with two rows of pale pillars, candles and faint wisps of mist; "
    "an archive of long dark shelves and heaps of scrolls; "
    "an eight-sided cell with one huge closed red book chained to a stone plinth; "
    "a dark chamber with a black, many-armed shadow spreading over the floor around a red ember; "
    "a lair with one treasure chest that has teeth and a red tongue, among ordinary furniture. "
)
_MAP_RULES = (
    "No text, no letters, no numbers, no labels, no title, no legend, no compass, no scale bar, no signature. No people, no animals. "
    "The space outside the walls is plain and empty. The whole map is inside the picture with a small margin on every side."
)
_MAP_STYLES = {
    "map-a1": (
        "Style: a hand-inked tabletop battle map on warm, aged parchment. Confident dark brown ink outlines of varied thickness, solid ink walls with fine cross-hatching along their outer side, "
        "muted watercolor floors in each room's own color, small neat ink details, and a faint square grid drawn over the floors only. ", ()),
    "map-b1": (
        "Style: a richly painted top-down map by candlelight. The second image shows ONLY the hand, colors and materials to use: dark ink outlines, dark walnut, brass, burgundy, forest green, crisp two-tone shadows; do not copy its room or its angle. "
        "Real floors (herringbone oak, flagstone, parquet, marble), patterned rugs, solid furniture with small soft shadows, thick walls of carved dark walnut with a thin brass edge. "
        "Warm pools of candlelight inside each room, and every room bright enough to read clearly; no light spills through a wall. Plain dark navy outside the walls. ",
        (".superpowers/heart-of-the-library/hall/dark-full.webp",)),
    "map-c1": (
        "Style: an old architect's presentation plan, ink and wash on cream laid paper. Walls filled solid with dark sepia ink (poche), hair-thin ruled lines for furniture, floor patterns drawn as fine line work, "
        "and one flat, transparent wash of color for each wing: ochre, rose, slate blue, violet, charcoal, and warm gold for the center. Precise, calm, much more diagram than painting, with generous empty floor. "
        "No dimensions and no notes. ", ()),
    "map-d1": (
        "Style: the map is the jeweled front cover of an old magical book. The ground is dark burgundy tooled leather; every wall is a raised band of aged brass, like the metal lines of cloisonne enamel; "
        "every room is a panel of enamel and inlaid wood set inside the brass, in a few deep, clear colors, with its objects simplified to bold, elegant emblems seen from above with thin gold outlines. "
        "Even, soft light and high contrast between floor and objects. Only faint tooling in the leather outside the walls. ", ()),
}
heart_round_14 = {
    name: {
        "prompt": _MAP_PLAN + style + _MAP_ROOMS + _MAP_RULES,
        "reference_image": [_MAP_DIR + "map-plan.png", *extra],
        "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
    }
    for name, (style, extra) in _MAP_STYLES.items()
}

# The colored blocks pulled c1 and d1 toward painting, so c2 gets the plan as thin lines and d2 gets it with empty rooms.
heart_round_14["map-c2"] = {
    "prompt": (
        "The reference is a line plan of a magical library, seen from straight above. Redraw it as a real architect's measured floor plan from about 1890, drafted with a ruling pen: a technical drawing, not a painting and not an illustration. "
        "Follow it exactly: position, size and outline of all 22 rooms, every wall and every doorway. "
        "Walls are filled solid black-brown ink. Everything inside the rooms is thin, even, sepia line work on almost empty floor: furniture appears only as plain outline symbols in plan, the way architects draw it, "
        "with no shading, no shadows, no texture, no wood grain, no light, no glow and no color of its own. "
        "Each wing has one single pale, flat, transparent watercolor wash over its floors, slightly uneven at the edges, and nothing else is colored: ochre for the top row, rose for the rooms at the right, slate blue at the left, "
        "violet at the bottom left, grey at the bottom right, warm gold for the large center room. Fine ruled floor patterns: tiles, parquet, flagstones. The paper is cream laid paper with slight foxing. "
        + _MAP_ROOMS.replace("The rooms, all restored, tidy and lived in: ", "What the outline symbols stand for (ignore color words, everything is line work): ")
        + _MAP_RULES
    ),
    "reference_image": [_MAP_DIR + "map-plan-lines.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
}
heart_round_14["map-d2"] = {
    "prompt": (
        "The reference is a floor plan of a magical library with 22 empty rooms, seen from straight above. Turn it into the jeweled cover of an old magical book, made in cloisonne enamel. "
        "Follow the plan exactly: position, size and outline of all 22 rooms, every wall and every doorway. "
        "The walls are raised bands of polished aged brass. The ground outside them is plain dark burgundy leather with very faint tooling. "
        "Each room is one flat panel of deep, glossy, jewel-like enamel in a single color with a subtle engraved pattern, and holds ONE large, bold emblem that fills most of the room, made of flat enamel shapes separated by thin gold wire. "
        "No realistic furniture, no wood grain, no small clutter, no shadows cast by objects, no scene: these are heraldic, stylized emblems like those on a tarot card or a stained glass window, flat and strictly front-on. "
        "The emblems, one per room: "
        "large center room, amber: a radiant open book inside a sunburst. "
        "Top row, bronze and brown enamel, from left to right: a square labyrinth; a crossed quill and inkwell; a gilded picture frame holding a small landscape; a marble bust in profile. "
        "Right, rose and crimson enamel: the many-sided room at the top right corner, in green: a flowering tree over a fountain; the rectangle below it on the left: a crystal chandelier; the small room on its right: parted red stage curtains; the wide room under them: a teapot with two cups. "
        "Left, sapphire enamel: the big round room: a brass telescope among stars; the small rectangle: a round flask with bubbling liquid; the room below it: three meshed gears; the small eight-sided room at the far left, in deep violet: a constellation inside a ring. "
        "Bottom left, violet and teal enamel: the irregular room at the far left, in teal: three pools with ripples; the long narrow room: a row of seven arched doors, each a different color; the round room: a mortar and pestle with herbs; the last room: a golden throne between two crystals. "
        "Bottom right, black and dark red enamel: the long narrow room: a row of pale pillars with curling mist; the wide room beside it: a row of shelves with scrolls; the eight-sided room: a red book bound in chains; the next dark room: a black star of tentacles around a red ember; the last room: a treasure chest with teeth and a tongue. "
        + _MAP_RULES
    ),
    "reference_image": [_MAP_DIR + "map-plan-empty.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
}

_MAP_STILL = (
    "Edit the reference image, a map seen from straight above. This is one frame of a before-and-after game, so the framing, the position, size and outline of every room, every wall and every doorway, "
    "and the place of every piece of furniture must match the reference exactly. Same art style, same line weight, same plain background outside the walls. No people, no text, no letters. "
)
# a1 put the throne in its own doorway, drew two books for one, and left rubble in rooms that should be finished.
heart_round_14["map-a2"] = {
    "prompt": (
        _MAP_STILL + "Change only these four things. "
        "1. Bottom left, the violet throne room with four crystals: remove the throne and the round steps from the top, where they block the doorway, so the carpet runs clear from the doorway down the room; "
        "and replace the small violet cushion on the oval at the bottom with that golden throne with a red seat, on round steps. "
        "2. Bottom, the eight-sided stone cell with four chains: replace the two small books by ONE large, closed, dark red book with brass corners, with the chains crossing over it. "
        "3. The long violet corridor: remove the loose stones and broken slabs from the floor. "
        "4. Bottom right, the room with the toothed treasure chest: replace the broken crates, rubble and scraps along the walls with whole, tidy furniture: a small table, two chairs, a cabinet, a bookcase. Keep the chest as it is. "
        "Everything else stays exactly the same."
    ),
    "reference_image": [_MAP_DIR + "map-a1.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
}
_MAP_RUIN = (
    _MAP_STILL + "Show the same library abandoned for a hundred years, before anyone restored it. Every room must look clearly ruined at a glance, even when the map is very small, and still be known for what it was. "
    "The walls keep their exact outline and thickness and stay closed: only their surface is worn, cracked and dusty. Doorways stay open and empty. Rubble stays inside its own room. "
    "All candles, lamps and glows are out. Floors are faded, stained and dusty, with cracks, missing boards or tiles, dead leaves and cobwebs in the corners. The colors are duller but every room keeps its own hue. Room by room: "
    "Center: the ring desk is split and collapsed on one side, the round rug torn and moth-eaten, stair treads broken, bookcases fallen or empty, armchairs overturned. "
    "Top row: the maze walls broken through in several places with fallen blocks and the lectern toppled; the writer's desk cracked, papers all over the floor, the chair on its side, shelves empty; "
    "the gallery's paintings slashed, crooked or fallen, statues broken in pieces, the red carpet in shreds; the busts knocked off and cracked, the round table split, scrolls torn. "
    "Right: the garden dead and overgrown, bare grey branches and brambles, the fountain dry and cracked; the ballroom's chandelier crashed and shattered on a floor with missing parquet; "
    "the theater's curtains in rags, a hole in the stage, seats tipped over; the tearoom's tables overturned, cloths dirty, china smashed. "
    "Left: the telescope broken in two with its lens shattered, the star floor cracked; the laboratory's flasks smashed with stains and scorch marks; the gears rusted, some fallen out, the clock face cracked with no hands; the star chart dark and cracked, books scattered. "
    "Bottom left: the three pools drained to murky black mud; the corridor's doors broken, hanging or boarded with planks, the runner torn; the apothecary's bottles smashed, herbs withered; the throne toppled and broken, crystals shattered and dark. "
    "Bottom right: half the pillars fallen across the long hall; the archive's shelves collapsed like dominoes over heaps of scrolls; the chained book with its chains rusted and torn pages around it, the plinth cracked; "
    "the black shadow larger, its arms reaching over the whole floor of its own room; the toothed chest among splintered furniture. "
)
heart_round_14["map-b1-ruined"] = {
    "prompt": _MAP_RUIN,
    "reference_image": [_MAP_DIR + "map-b1.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
}

# The first ruin broke the maze's outer wall, opened a passage between two wings, and left five rooms looking nearly whole.
_MAP_RUIN_2 = (
    _MAP_RUIN
    .replace("Doorways stay open and empty.", "There are no new openings: a wall that is closed in the reference is closed here too, above all the wall between the long violet corridor and the long hall of pillars. "
             "No wall around a room is broken through, and nothing lies outside the walls. Doorways stay open and empty.")
    .replace("the maze walls broken through in several places with fallen blocks and the lectern toppled",
             "only the low walls inside the maze are broken, with gaps and fallen blocks, while the thick wall around that room stays whole; the lectern is toppled")
    .replace("the gallery's paintings", "every pale marble floor is now grey-brown with dirt, cracked and missing slabs; the gallery's paintings")
    .replace("the telescope broken in two with its lens shattered, the star floor cracked", "the telescope snapped into two separate pieces lying apart on the floor, its lens shattered, the star floor faded to grey-blue with a wide jagged crack and missing tiles")
    .replace("the laboratory's flasks smashed", "the laboratory's tables tipped over, nearly all flasks smashed")
    .replace("the gears rusted, some fallen out, the clock face cracked with no hands", "every gear dull orange-brown with rust, two small gears fallen out onto the floor, the clock face split by a black crack, with a piece missing and no hands")
    .replace("the tearoom's tables overturned", "half of the tearoom's tables lying on their sides, chairs scattered, the rug or floor stained brown")
    .replace("the apothecary's bottles smashed", "the apothecary's counter broken in the middle, its bottles smashed into colored stains")
    .replace("the black shadow larger,", "the red ember still glows dimly in the middle of the black shadow, which is larger,")
)
heart_round_14.update({
    name: {
        "prompt": _MAP_RUIN_2,
        "reference_image": [_MAP_DIR + base],
        "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
    }
    for name, base in (("map-b1-ruined-2", "map-b1.png"), ("map-a2-ruined", "map-a2.png"))
})

# One wing at a time ruins far better than the whole map at once. map-b1-spire.png is the 818 px square at (23, 409) of map-b1.png, enlarged to 2048.
heart_round_14["map-b1-spire-ruined"] = {
    "prompt": (
        "Edit the reference image, four rooms of a library map seen from straight above. This is one frame of a before-and-after game, so the framing, the position, size and outline of every room, every wall and every doorway "
        "must match the reference exactly. The walls keep their dark wood color, brass edges and full thickness, with no gaps and no new openings. Same art style, same line weight, same plain navy outside the walls. "
        "Whatever is cut off at the edges of the picture stays as it is. No people, no text, no letters, no numbers. "
        "Show these four rooms abandoned for a hundred years, before anyone restored them. The damage is heavy and large, so that each room looks wrecked at a glance even when the picture is very small, and is still known for what it was. "
        "All light is out; everything is grey with dust, faded and dirty, with thick cobwebs in the corners and rubble that stays inside its own room. "
        "Round observatory: the brass telescope is snapped into two dull, tarnished pieces lying well apart on the floor, its lens in splinters; the star floor is faded to grey-blue, with a wide jagged crack across it and a third of its tiles missing, showing dark earth. "
        "Laboratory: all three benches are toppled or broken in half, every flask is smashed, glass lies all over the floor, with a large black scorch mark and spilled green and purple stains. "
        "Clockwork chamber: every gear is flaking orange-brown rust, two of the outer gears have fallen and lie flat and bent on the floor, teeth are missing; the clock face is broken, with a third of it gone, no hands and no numerals; oil stains on buckled floor plates. "
        "Eight-sided star archive: the violet star chart is dark, lifeless and shattered like broken glass, with pieces missing; the books around it are torn, with loose pages everywhere."
    ),
    "reference_image": [_MAP_DIR + "map-b1-spire.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
}


# Round 15: candidate B again (map-b1.png gives the style), as one building with hallways, in the three layouts of sketch_map.py.
# Each room is described once here; a layout only says where the rooms are.
_ROOM = {
    "heart": "the grand entrance hall, by far the largest and brightest room: a ring-shaped librarian's desk on a round burgundy rug, a grand staircase at the upper left, bookcases along the walls, armchairs, warm honey-colored oak herringbone",
    "5": "a stone labyrinth of low walls with a lectern in its middle",
    "8": "a writer's study with a desk, manuscript pages, quill, candle and bookcase",
    "10": "a picture gallery with gilt-framed paintings along its walls, statues on plinths and a long dark red carpet",
    "13": "a round-ended alcove with pale busts along the curved wall and a round table of scrolls",
    "3": "a walled garden with lawn, trees, flowers, a path and a round fountain",
    "14": "a ballroom with a polished parquet dance floor and an inlaid star under a great chandelier",
    "16": "a small theater with a wooden stage, red velvet curtains and rows of seats",
    "15": "a tearoom with six small round tables with white cloths, teapots and chairs",
    "6": "a round observatory with one huge brass telescope on a dark blue floor of stars",
    "17": "a laboratory with benches of colored flasks and copper tubes",
    "18": "a clockwork chamber with big meshed brass gears around a plain clock face that has two hands, short tick marks and no numerals at all",
    "19": "an eight-sided star archive with a glowing violet star chart in the floor",
    "2": "a cave-like room of three glowing turquoise pools with mossy stones",
    "9": "a very long corridor room with many differently colored doors along both sides and a violet runner",
    "20": "an eight-sided apothecary with a counter, bottles, a mortar and bunches of herbs",
    "21": "a throne room with a golden throne on a round dais at its bottom end, a violet carpet and four crystals",
    "1": "a long hall with two rows of pale pillars, candles and faint wisps of mist",
    "7": "an archive of long dark shelves and heaps of scrolls",
    "4": "a cell with one huge closed red book chained to a stone plinth",
    "11": "a dark chamber with a black, many-armed shadow spreading over the floor around a red ember",
    "12": "a lair with one treasure chest that has teeth and a red tongue, among ordinary furniture",
}
_WING_LOOK = {
    "A": "The scholarly wing: dark forest green carpets and dark grey-green slate or walnut floors; its stone is dark and muted, never white",
    "G": "The romantic wing: rose, blush and gold floors and rugs",
    "I": "The wing of invention: slate blue floors with brass inlay",
    "E": "The enchanted wing: violet and teal floors",
    "S": "The shadowy wing: charcoal black stone with dark red accents",
}
_LAYOUT_ROOMS = {
    "spine": {
        "halls": "One main hallway runs from the round room at the far left into the left side of the large central room, and goes on from its right side to a small stair at the far right outer wall. "
                 "A short side hallway turns up from it on each side of the central room. A short entrance hallway leads from the bottom of the central room down to a stair in the outer wall.",
        "I": ("at the far left and upper left", {"19": "eight-sided room at the far left, above the round room", "6": "round room at the far left, at the end of the main hallway", "17": "top left corner", "18": "below that"}),
        "A": ("in a row at the top middle, from left to right", {"5": "first", "8": "second", "10": "third, the widest", "13": "last"}),
        "G": ("at the upper right", {"16": "upper left of the four", "3": "top right corner", "14": "lower left of the four", "15": "lower right of the four"}),
        "E": ("at the lower left", {"2": "bottom left corner", "20": "eight-sided room under the main hallway", "21": "next to it on the right", "9": "along the bottom"}),
        "S": ("at the lower right", {"4": "first under the main hallway", "11": "second", "12": "third, at the right", "1": "along the bottom", "7": "bottom right corner"}),
    },
    "ring": {
        "halls": "A hallway runs all the way round the large central room, like a square ring. A side hallway leads from it to the left, between the round room and the eight-sided room. "
                 "An entrance hallway leads from the bottom of the ring straight down to a stair in the outer wall.",
        "A": ("in a row at the top, from left to right", {"5": "first", "8": "second", "10": "third, the widest", "13": "last"}),
        "G": ("at the right", {"14": "upper left of the four", "16": "upper right", "15": "lower left, a tall room", "3": "lower right"}),
        "I": ("at the left", {"6": "round room at the far left", "17": "tall room to its right", "19": "eight-sided room below the side hallway", "18": "to its right"}),
        "E": ("at the bottom left", {"2": "bottom left corner", "9": "long room under the ring", "20": "eight-sided room below that", "21": "to its right"}),
        "S": ("at the bottom right", {"1": "long room under the ring", "7": "to its right", "4": "first in the bottom row", "11": "second", "12": "bottom right corner"}),
    },
    "compact": {
        "halls": "Only three short hallways, each closed off by walls and doors: one at the lower left of the large central room, running left; one at its lower right, running up and down; and a small square one under the middle of its bottom wall.",
        "I": ("at the left", {"6": "large round room at the top left corner", "17": "below it on the left", "18": "to its right, a tall room", "19": "eight-sided room at the left edge"}),
        "A": ("in a row at the top, from left to right", {"5": "beside the round room", "8": "second", "10": "third, the widest", "13": "last"}),
        "G": ("at the right", {"3": "top right corner", "14": "beside the central room", "16": "to its right", "15": "wide room below them"}),
        "E": ("at the bottom left", {"2": "tall room at the bottom left corner", "9": "long room along the middle", "20": "eight-sided room below it", "21": "to its right"}),
        "S": ("at the bottom right", {"1": "long room with pillars", "7": "to its right", "4": "first in the bottom row", "11": "second", "12": "bottom right corner"}),
    },
}


def _building_prompt(name, extra=""):
    layout = _LAYOUT_ROOMS[name]
    rooms = "; ".join(
        f"{_WING_LOOK[wing]}, {where}: " + ", ".join(f"{place}: {_ROOM[n]}" for n, place in parts.items())
        for wing, (where, parts) in ((w, layout[w]) for w in "AGIES"))
    return (
        "The FIRST image is a block plan of one large building, a magical library, seen from straight above. Redraw it as a finished map. "
        "Follow the first image exactly for the layout: the outline of the building, the position, size and shape of every room and every hallway, every wall and every door stay where they are. "
        "The SECOND image shows ONLY the painting style: its ink outlines, materials, candlelight and way of drawing furniture. It has a different, older layout: do not copy its layout, its gaps between rooms, or the place of anything in it. "
        "Strictly top-down orthographic view, like a tabletop dungeon map: the camera looks straight down, no perspective, no isometric angle; every wall shows only its top, as a band of even thickness. "
        "It is ONE solid building inside one thick outer wall. Neighboring rooms share a single wall, one wall thick, of dark walnut with a thin brass edge; there are no gaps, moats or empty strips between rooms. "
        "The solid brown areas of the plan are solid wall. Each small orange block in the plan is a closed wooden door set in the wall, seen from above; draw a door at every one, and no other openings. Nothing but doors crosses a wall. "
        "HALLWAYS, grey in the plan, are narrow, plain and empty: worn dark stone flags with one narrow, plain, dark runner, a few small wall lamps and no furniture, clearly darker and quieter than the rooms. They are continuous and open from end to end. " + layout["halls"] + " "
        "ROOMS, all restored, tidy and lived in; the flat blocks are placeholders, so redraw each as a finished object in the same place, large and simple enough to be known when the map is very small. "
        "In the center: " + _ROOM["heart"] + ". " + rooms + ". "
        "The center room is the brightest place on the map; no other floor is white or as bright. The wings can be told apart at a glance by the color of their floors and rugs. "
        + extra +
        "Outside the building everything is plain dark navy. The whole building is inside the picture with a margin on every side. "
        "No text, no letters, no numbers, no numerals, no labels, no compass, no signature. No people, no animals."
    )


heart_round_15 = {
    f"map-{name}-1": {
        "prompt": _building_prompt(name),
        "reference_image": [_MAP_DIR + f"map-{name}-plan.png", _MAP_DIR + "map-b1.png"],
        "model": "gemini-nano-banana-3", "aspect_ratio": shape, "image_size": "2K",
    }
    for name, shape in (("spine", "16:9"), ("ring", "4:3"), ("compact", "4:3"))
}

# The whole of map-b1.png pulled the other two back toward its own layout: compact got half of the old rooms, ring got extra doors.
# So the second try shows only a piece of it: map-style-heart.png is the box (803, 528, 1560, 1190) of map-b1.png.
_ONLY_THESE_DOORS = (
    "Count the doors: a wall without an orange block in the plan has no door, no window and no opening of any kind. The Lost Garden, the pools and every other room are inside the same outer wall as the rest of the building. {} "
)
for _name, _doors in (
    ("ring", "The central room has exactly four doors, one in the middle of each side. The round observatory is a full circle with a closed wall, with one door at its right and one at its bottom, onto the side hallway. "
             "The clockwork chamber has a door at its top and one at its left, none toward the ring. The garden's only door is at its left. The corridor with colored doors has no door to the entrance hallway."),
    ("compact", "The long corridor room with colored doors exists only ONCE. The octagonal rooms and the throne room stand directly under the long rooms and share their walls. "
                "The hall of pillars and the archive are the same height, in one row, directly under the central room and the tearoom."),
):
    heart_round_15[f"map-{_name}-2"] = {
        **heart_round_15[f"map-{_name}-1"],
        "prompt": _building_prompt(_name, _ONLY_THESE_DOORS.format(_doors)).replace("It has a different, older layout: do not copy its layout, its gaps between rooms, or the place of anything in it. ", "It is one room of another map: use its hand, not its room. "),
        "reference_image": [_MAP_DIR + f"map-{_name}-plan.png", _MAP_DIR + "map-style-heart.png"],
    }
heart_round_15["map-spine-2"] = {
    "prompt": (
        "Edit the reference image, a map of one building seen from straight above. The framing and the position, size and outline of every room, hallway, wall, door and piece of furniture stay exactly as they are. Same art style. Change only these three things. "
        "1. The clock face in the middle of the big brass gear, at the upper left: replace it with a plain cream clock face with two dark hands and twelve short tick marks. No numerals and no letters. "
        "2. The walled garden in the top right corner has two openings in its bottom wall, close together. Close the left one, where the stepping stones meet the wall, with the same solid walnut and brass wall. Keep the right one, the door to the tearoom below, and lead the stepping stones to it. "
        "3. The large eight-sided room in the center: make its oak floor lighter and warmer, a glowing honey gold, as if lit by a great chandelier, so it is clearly the brightest room of the map. The light stays inside its walls. "
        "Nothing else changes. No text, no people."
    ),
    "reference_image": [_MAP_DIR + "map-spine-1.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "16:9", "image_size": "2K",
}


# Round 16: the Ring layout, finished. ring_map.py closes the extra doors and cuts out the pictures these start from.
_CUT_STILL = (
    "Edit the reference image, a part of a library map seen from straight above. This is one frame of a before-and-after game, so the framing, the position, size and outline of every room, every wall, every door and every hallway "
    "must match the reference exactly, to the pixel. The walls keep their dark wood color, brass edges and full thickness, with no gaps and no new openings; the doors in them stay as they are. Same art style, same ink line weight. "
    "Whatever is cut off at the edges of the picture stays as it is. No people, no text, no letters, no numbers. "
)
_RING = _MAP_DIR + "map-ring-"
heart_round_16 = {
    "map-ring-heart-gold": {
        "prompt": (
            _CUT_STILL + "Change only the large eight-sided room in the center, in these three ways. "
            "1. Its light: a great chandelier above now fills the whole room with warm golden candlelight. The oak herringbone floor becomes a bright, glowing honey gold from wall to wall, the round rug a rich warm red, the wood a warm amber. It is bright all over, not only in the middle, with no dark corners. "
            "2. At the middle of its bottom wall, in front of the door, remove the desk with the open book and the bench behind it, so the floor there is empty and the way through the door is free. "
            "3. Remove everything else along the bottom wall between the two slanted corners, except one potted plant on each side of the door, standing well apart from it. "
            "The stairs, the ring desk, the rug, the armchairs, the small tables and the bookcases stay exactly where they are. The light stays inside this room: the grey stone hallway around it, the walls and everything else keep their colors."
        ),
        "reference_image": [_RING + "3-heart.png"],
        "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
    },
}
# Restored, the Mimic's Lair and the archive beside it still looked half ruined, which would hide the change when a room is cleared.
heart_round_16["map-ring-shadow-tidy"] = {
    "prompt": (
        _CUT_STILL + "These five dark rooms are restored: swept, whole, tidy and lit by candles, still dark and a little eerie. Change only these things. "
        "Room with the toothed chest, at the lower right: remove every loose slab, scrap, paper and stone from the floor and all cracks; put a clean dark red rug with a thin gold border under the chest; "
        "stand the desk, chairs, armchairs and cabinets upright and neatly along the walls, with a lit candle on the desk. The chest stays exactly as it is. "
        "Archive, at the upper right: the floor is clean and bare, with no loose scrolls or papers; the scrolls are stacked neatly on the shelves and along the walls; a lit candle stands at each end. "
        "Cell with the chained book, at the lower left: the floor slabs are whole, with no cracks; a lit candle stands in each corner. "
        "Chamber of the black shadow: the floor slabs are whole, with no cracks and no red splashes on the walls. "
        "The hall of pillars stays exactly as it is."
    ),
    "reference_image": [_RING + "3-shadow.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "21:9", "image_size": "2K",
}
_CUT_RUIN = (
    _CUT_STILL + "Show {rooms} abandoned for a hundred years, before anyone restored them. The damage is heavy and LARGE, so that each room looks wrecked at a glance even when the picture is very small, and is still known for what it was. "
    "All light is out: no candle burns, no lamp, crystal, pool or chart glows. Floors are dull, grey with dust, cracked and stained, with big patches of missing floor showing dark earth; thick grey cobwebs fill the corners. Colors are faded, but each room keeps a trace of its own hue. "
    "Rubble stays inside its own room and never lies on a wall or in a hallway. The grey stone hallways, their runner and their small lit lamps stay exactly as they are, clean and whole{others}. "
)
_NO_OTHERS = ", and so does every room that is only partly in the picture"
_RUINS = {
    "archives": ("21:9", "the four rooms in the top row", _NO_OTHERS,
        "First room, the stone maze: the low walls inside it are broken through in many places, with heaps of fallen blocks in the paths; the lectern lies toppled and split, its book torn to loose pages; roots push up through the floor. "
        "Second room, the writer's study: the desk is broken in half and collapsed, the red chair lies on its side, both bookcases have fallen forward with their books spilled across the floor, papers lie everywhere, the plant is a dead brown stalk. The green carpet is torn with large holes. "
        "Third room, the gallery: every statue is broken off its plinth and lies in pieces, picture frames hang crooked, empty or lie smashed on the floor, the long red carpet is in shreds with wide gaps, the benches are snapped, the green carpet is moth-eaten, with bare boards showing. "
        "Fourth room, the round-ended alcove: the busts are knocked down and cracked, heads lying on the floor; the round table is split in two and collapsed, scrolls torn and scattered; the green carpet is grey and ripped."),
    "gallery": ("4:5", "the four large rooms", "",
        "Upper left, the ballroom: the chandelier has crashed onto the middle of the floor, a bent, broken wheel of dull metal in a wide star of shattered crystal; a third of the parquet is missing or buckled, the inlaid star is cracked, the red curtains hang in rags, one pillar has fallen. Nothing shines. "
        "Upper right, the theater: the stage has a huge jagged black hole and broken boards, the red curtains are torn down in dirty rags, most seats are tipped over or smashed, the spotlights are off. "
        "Lower left, the tearoom: four of the six tables are overturned and lie on their sides, cloths dirty and trailing on the floor, china smashed in white splinters, chairs broken and scattered, cabinets fallen over; the rose floor is faded to grey pink, stained brown, with large holes. "
        "Lower right, the garden: everything is dead: bare grey trees and brown brambles sprawling across half of the floor, yellow-brown dead grass, the fountain dry, cracked and choked with weeds, no water, the stone path broken up."),
    "spire": ("4:5", "the four rooms of the workshop wing: the round observatory, the laboratory beside it, the eight-sided star room and the clock room", _NO_OTHERS,
        "Round observatory: the brass telescope is snapped into two dull, tarnished pieces lying well apart on the floor, its lens in splinters; the star floor is faded to grey-blue, with a wide jagged crack across it and a third of its tiles missing, showing dark earth. "
        "Laboratory: all benches are toppled or broken in half, every flask is smashed, glass lies all over the floor, with a large black scorch mark and dried green and purple stains. "
        "Clock room: every gear is flaking orange-brown rust, two of the outer gears have fallen and lie flat and bent on the floor, teeth are missing; the clock face is split, with a third of it gone, no hands and no numerals; oil stains on buckled floor plates. "
        "Eight-sided star room: the violet star chart is dead and unlit, dark grey-violet, shattered like broken glass, with large pieces missing; the star in its middle is black. Nothing there glows."),
    "enchanted": ("21:9", "the four rooms of the violet wing at the left: the cave of pools, the long violet corridor with colored doors, the eight-sided apothecary and the throne room", _NO_OTHERS,
        "Cave of pools: all three pools are drained, dry basins of cracked brown mud with a little black sludge, no turquoise and no glow anywhere; the moss is dead and brown, fallen rocks lie across the floor. The outline of the rock stays the same. "
        "Long corridor: the small colored doors along both walls are broken, faded, hanging crooked or boarded over with planks; the violet runner is ripped into three ragged pieces; broken floorboards and dark holes, planks and fallen plaster lie along its whole length. "
        "Apothecary: the counter is broken in several places, its bottles smashed into dark stains, the oval table is overturned, herbs are withered to brown, jars lie in shards. "
        "Throne room: the golden throne is toppled on its side, tarnished and broken, the round steps are cracked apart, all four crystals are shattered into dull grey splinters, the violet carpet is torn and dirty, the lamps are out."),
    "shadow": ("21:9", "the five dark rooms: the long hall of pale pillars, the archive beside it, the cell with the chained book, the chamber of the black shadow and the room with the toothed chest", _NO_OTHERS,
        "They are dark rooms, so the damage must stand out in lighter greys: pale rubble, dust, splintered pale wood, white cobwebs. "
        "Hall of pillars: half of the pillars have fallen and lie broken in long pale pieces right across the floor, the dark red runner is torn to rags, the candles are burnt out, big cracks in the floor. "
        "Archive: the tall shelves have collapsed onto each other like dominoes, lying slanted over heaps of pale scrolls and torn paper that cover most of the floor. "
        "Cell: the stone plinth is cracked in two, the red book lies torn open and faded with loose pages all around, the chains are rusted orange and two of them have snapped. "
        "Shadow chamber: the black many-armed shadow is larger, its arms reaching to every wall over broken, heaved-up pale floor slabs; the ember in its middle is only a dull dark red, with no glow. "
        "Chest room: the toothed chest stays in its place, but dusty, among splintered furniture: tables and chairs smashed to pale boards, armchairs ripped open with stuffing coming out."),
}
heart_round_16.update({
    f"map-ring-{wing}-ruined": {
        "prompt": _CUT_RUIN.format(rooms=rooms, others=others) + broken,
        "reference_image": [_RING + f"4-{wing}.png"],
        "model": "gemini-nano-banana-3", "aspect_ratio": shape, "image_size": "2K",
    }
    for wing, (shape, rooms, others, broken) in _RUINS.items()
})
# The Heart must look like the ruined Heart room the player already knows, so that picture goes along (for its look only).
heart_round_16["map-ring-heart-ruined"] = {
    "prompt": (
        _CUT_RUIN.format(rooms="the large eight-sided room in the center", others="") +
        "The SECOND image is the same hall as the player knows it from inside, before the repairs: take from it only the look of decay, the dull grey-brown dusty herringbone, the cold blue-grey light, the frayed dark red rug and the rough planks nailed over the door. Do not copy its view or its layout. "
        "The room: the golden light is gone, the oak floor is dull grey-brown with dust, with many missing boards and two big dark holes. A great iron chandelier has crashed onto the ring-shaped desk: a bent, broken wheel hung with cobwebs and dead candles, and the desk is split and collapsed on one side beneath it. "
        "The round rug is torn, moth-eaten and faded. Several stair treads are broken through. The bookcases have fallen or stand empty with books spilled on the floor. The armchairs are overturned, with stuffing coming out. "
        "In front of each of the four doors, on the floor just inside the room, lie rough planks crossed over each other, as if the door had been boarded up. Plaster, papers and rubble are strewn about. No candle burns."
    ),
    "reference_image": [_RING + "4-heart.png", ".superpowers/heart-of-the-library/hall/dark-rundown.webp"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
}
# First try: at phone size the ballroom and the tearoom still looked whole. This one starts from it, not from the restored wing.
heart_round_16["map-ring-gallery-ruined-2"] = {
    "prompt": (
        _CUT_STILL + "Two of these four ruined rooms must look far more wrecked, so that it is plain even when the picture is very small. Change only these two rooms. "
        "Upper left, the ballroom: the floor loses all its golden color and becomes dull grey-brown, thick with grey dust; the inlaid star is almost worn away, with a very large jagged hole through its middle and the crashed, bent chandelier lying half in the hole; "
        "half of the parquet is gone, showing dark earth and broken joists, with heaps of splintered boards. "
        "Lower left, the tearoom: the pink floor becomes a dull, dirty grey-brown with only a few faded pink scraps of carpet left, and three very large dark holes. Of the six round tables only one still stands; "
        "the other five have been thrown over: their tabletops are split and lie on edge or upside down with legs in the air, no longer round and white, their dirty grey cloths dragged across the floor. The red chairs are smashed or lie on their sides, scattered all over the room. The plants in the corners are dead brown stalks. "
        "The theater and the garden stay exactly as they are."
    ),
    "reference_image": [_RING + "gallery-ruined.png"],
    "model": "gemini-nano-banana-3", "aspect_ratio": "4:5", "image_size": "2K",
}


# Round 17: the hallways ruined, all of them in one picture. ring_map.py hallcut makes the two pictures it starts from.
_HALL_RUIN = (
    "Edit the FIRST image, a part of a library map seen from straight above. This is one frame of a before-and-after game, so the framing, the position, size and outline of every room, every wall, every door and every hallway "
    "must match the first image exactly, to the pixel. The walls keep their dark wood color, brass edges and full thickness, with no gaps and no new openings; the doors in them stay as they are. Same art style, same ink line weight. "
    "Whatever is cut off at the edges of the picture stays as it is. No people, no text, no letters, no numbers. "
    "Change ONLY the grey stone hallways: the ring of hallway around the large center room, the side hallway that leads off to the left, and the entrance hallway that leads down to the steps. Every room and everything in it stays exactly as it is. "
    "Show the hallways abandoned for a hundred years, before anyone restored them. It must be plain at a glance even when the picture is very small, so the changes are LARGE and run along the whole length of every hallway: "
    "1. The dark blue runner carpet is a ruin: torn into separate ragged pieces of different lengths, with long stretches missing altogether, where the bare floor shows from side to side. What is left is faded to a pale, dusty grey-blue, with frayed, ripped ends, holes and curled corners. About half of the runner is gone, spread evenly over all the hallways. "
    "2. The floor is pale with thick grey-brown dust, clearly lighter and browner than before. Many flagstones are cracked across, some are lifted and tilted, a few are missing and show dark earth. "
    "3. Every small wall lamp is dead: dark, dull iron with broken glass, some hanging crooked. No lamp glows and there is no warm light anywhere in the hallways, not on the floor and not on the runner. "
    "4. Thick pale cobwebs in the corners of the hallways, and small heaps of broken stone and plaster lying against the foot of the walls. "
    "It is still plainly a hallway that one can walk along from end to end: nothing large lies in the way, there is no furniture and no big hole. It is quieter and emptier than the ruined rooms. Rubble and cobwebs stay on the hallway floor and never lie on a wall, on a door or in a room. "
    "The SECOND image is the same map with its rooms ruined: take from it only the look of dust, cracks, torn carpet and cobwebs."
)
heart_round_17 = {
    "map-ring-halls-ruined": {
        "prompt": _HALL_RUIN,
        "reference_image": [_RING + "4-halls.png", _RING + "ruined-halls-look.png"],
        "model": "gemini-nano-banana-3", "aspect_ratio": "5:4", "image_size": "2K",
    },
}


# Rounds 18 and 19: display pieces, each alone on flat magenta. export_pieces.py cuts them. See "Display pieces" in README.md.
# Round 18 was the concept round. Its raven, cat, candle and painting are used; the others are where round 19 starts.
_PIECES = ".superpowers/heart-of-the-library/source/pieces/"
_card = lambda name: _PIECES + f"cards/{name}.png"


def _piece(prompt, *refs):
    return {"prompt": prompt, "reference_image": [r if "/" in r else _PIECES + r + ".png" for r in refs],
            "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K"}


_HAND = (
    "Draw it in the hand of the room picture: confident near-black ink outlines, thickest around the silhouette and thinner inside, exactly as heavy as the outlines of the red armchair; "
    "flat, muted, slightly dusty color with soft paper texture and crisp two-tone shadows; the light falls softly from the upper left. "
    "The camera looks down from above at a high three-quarter angle, as at the round table in the room picture: the tops of flat things are seen as wide ellipses or diamonds. "
    "It is a painted game-room object, matte and solid. Not anime, not glossy, no thin gray lines, no pale rim light, no big sparkling eyes, no glow. No text or letters. "
)
_ALONE = (
    "Draw exactly ONE object, described below, alone in the middle of a completely flat, even, pure magenta (#FF00FF) background, filling about 85 percent of the picture's height. "
    "No floor, no wall, no shadow on the background, no frame, no other objects. The magenta is only the background: none of it reflects in the object, and it shows cleanly through every gap in the object. "
    "The first image shows WHO or WHAT to draw: keep its character, but not its drawing style. "
    "The second image shows ONLY the art style, the line weight and the camera angle to use: do not draw its furniture. "
)

# Round 18. glass-1 is only the start of candle-1, mask-1 and plan-glass. plan-*.png are block models drawn in code.
display_round_18 = {
    "raven-1": _piece(
        _ALONE +
        "The object: "
        "the raven from the character picture, perched on a slim, aged BRASS bird stand. "
        "Keep what makes it this raven: "
        "a large, hunched, brooding blue-black raven, body turned to the right with the head turned back over its shoulder to look left, a heavy pale bone-colored beak, one stern pale eye, shaggy throat feathers, ragged feathers sticking up from the crown, and long loose slate-blue wing and tail feathers. "
        "It grips the short brass crossbar with both gray feet. "
        "The stand is a low T-shaped perch: "
        "a round, stepped brass foot, a slim post and a crossbar with small ball ends. "
        "The raven is the larger half of the height, the stand the smaller half. "
        "The top of the raven's head is only slightly higher than the top of the armchair's back would be. "
        + _HAND, _card("raven-familiar"), "style-floor"),
    "cat-1": _piece(
        _ALONE +
        "The object: "
        "the charcoal gray cat, SITTING upright on a small stack of three old tomes. "
        "From the character picture keep the pose and the idea: "
        "the cat sits upright on the books with its front paws together, its tail hanging down over the edge of the books, wearing a thin collar with one small round brass-set stone; "
        "the three thick books have worn covers in tan, cream and brown with plain cream page edges. "
        "From the LAST image keep the cat itself, it must be recognizably the same animal: "
        "a natural, realistically proportioned adult cat with a short charcoal gray coat, a small head, a defined muzzle, pinkish inner ears, white whiskers and small, half-closed amber eyes, dignified and a little aloof. "
        "Cat and books together are about two thirds as tall as the armchair. "
        + _HAND, _card("tome-bound-cat"), "style-floor", "ref-heart-cat"),
    "dragon-1": _piece(
        _ALONE +
        "The object: "
        "the small dragon from the character picture, sitting on its telescope. "
        "Keep what makes it this dragon: "
        "a stocky young dragon, dusty teal-gray with darker spots, a pale cream throat and belly, a rounded snout, stubby tan horns and frill, wings half open whose dark violet-blue skin is speckled with tiny pale stars, head raised, looking left. "
        "Its eyes are dark blue and calm, smaller than in the character picture. "
        "It sits like a dog on top of the telescope's tube with its front claws on the tube. "
        "The telescope: "
        "a short, thick, cream-enameled tube with aged brass bands and fittings, pointing up to the left and down to the right, on a stout, low brass and iron column with a round, stepped foot that stands flat on the floor, seen from above as a wide ellipse. "
        "The dragon is as big as a medium dog. "
        "No scattered lines under the foot. "
        + _HAND, _card("pocket-dragon"), "style-floor"),
    "glass-1": _piece(
        "Finish the first image, a rough block plan of a small wall shelf on a flat magenta background, as a real painted object. "
        "Keep the shelf's position, size and angle exactly. "
        "The brown block becomes a thick, dark walnut board with a simple molded edge; "
        "the two tan blocks under it become two small, aged brass scroll brackets. "
        "On the shelf: "
        "the magnifying glass from the character picture, standing upright on its heavy round handle end, which is set in a small, round, stepped brass base like a trophy; "
        "the handle is vertical and the big lens is at the top, turned toward the viewer. "
        "Keep what makes it this one: "
        "a big round lens in a thick bronze-brass ring over dark teal enamel, a small second lens at its left side, scrolled brass fittings at the neck, and a stout teal handle with brass bands and a heavy round end. "
        "The curling silver clouds around the lens become a few small, solid, pale pewter cloud scrolls fixed to the ring. "
        "The glass is clear pale blue-gray, opaque. "
        "The object is BIG for the shelf: "
        "it reaches up about 900 pixels above the board, nearly to the top of the picture, and stands firmly on the middle of the board, with a small dark contact shadow on the board only. "
        "Nothing else is on the shelf. "
        "The background stays completely flat, even, pure magenta (#FF00FF): "
        "no wall, no shadow on it, no reflection of it; "
        "it shows cleanly through every gap. "
        "The LAST image shows ONLY the art style, the line weight and the camera angle: "
        "do not draw its furniture. "
        "The other image shows WHAT stands on the shelf: "
        "keep its character, but not its drawing style. "
        "It hangs on the room's LEFT wall, which recedes to the upper right: "
        "every horizontal line of it that runs along the wall rises to the right at 30 degrees, and every vertical line stays vertical. "
        "The wall itself is not drawn. "
        + _HAND, "plan-shelf", _card("detectives-magnifying-glass"), "style-wall"),
    "cloak-1": _piece(
        _ALONE +
        "The object: "
        "the hooded cloak from the character picture, hung up for display from a short, dark walnut wall rail with two brass pegs and a brass hook in the middle. "
        "Keep what makes it this cloak: "
        "heavy cream cloth, a deep slate-teal hood and crossed collar with a dark lining, one round clasp at the breast, and a wide woven band of pictures along the hem (brown pines, blue waves, a small teal dragon, a golden beast) edged with teal stripes. "
        "It hangs empty, from its hood and shoulders, in long, heavy, straight folds, closer to the wall and narrower than in the character picture, not as if someone wears it. "
        "It hangs on the room's LEFT wall, which recedes to the upper right: "
        "every horizontal line of it that runs along the wall rises to the right at 30 degrees, and every vertical line stays vertical. "
        "The wall itself is not drawn. "
        "The LAST image shows a picture hanging on that same wall: "
        "slant the rail and the cloak exactly as it is slanted. "
        "Do not draw the picture. "
        + _HAND, _card("cloak-of-the-story-weaver"), "style-wall", "ref-heart-painting"),
    "candle-1": _piece(
        "Edit the first image, a small wall shelf on a flat magenta background. "
        "Keep the shelf and its brackets exactly as they are: "
        "same position, size, angle, wood, outlines. "
        "Remove the magnifying glass and its base, and put the object below in its place. "
        "The object: "
        "the candle from the character picture, thick and tall, standing in the middle of the board. "
        "Keep what makes it this candle: "
        "a dusty violet wax pillar painted with one vertical chain of teal warding ornaments (rings, crescents, small diamonds and curls, no letters), cream wax melted over the top and dripping down the sides, one calm small flame, and a dark navy, ringed metal foot. "
        "The flame is a plain, solid cream and amber shape without any glow around it. "
        "The object is BIG for the shelf: "
        "it reaches up about 900 pixels above the board, nearly to the top of the picture, and stands firmly on the middle of the board, with a small dark contact shadow on the board only. "
        "Nothing else is on the shelf. "
        "The background stays completely flat, even, pure magenta (#FF00FF): "
        "no wall, no shadow on it, no reflection of it; "
        "it shows cleanly through every gap. "
        "The LAST image shows ONLY the art style, the line weight and the camera angle: "
        "do not draw its furniture. "
        "The other image shows WHAT stands on the shelf: "
        "keep its character, but not its drawing style. "
        + _HAND, "glass-1", _card("warding-candle"), "style-wall"),
    "mask-1": _piece(
        "Edit the first image, a small wall shelf on a flat magenta background. "
        "Keep the shelf and its brackets exactly as they are: "
        "same position, size, angle, wood, outlines. "
        "Remove the magnifying glass and its base, and put the object below in its place. "
        "The object: "
        "the mask from the character picture, worn by a plain, dark walnut display bust: "
        "a smooth, featureless egg-shaped head on a short neck and a small round stepped foot, like a hat maker's stand, only as large as it must be to carry the mask. "
        "It faces the viewer, turned slightly to the lower right. "
        "Keep what makes it this mask: "
        "a bone-white beast face with short pointed ears, empty black eye holes, a broad snout with two nostrils, small fangs along the lower edge, slate-blue inner ears and eye corners, a bronze ornament on the forehead, and black cords: "
        "the cords are tied around the back of the bust, and one knotted black tassel hangs at each side of the face. "
        "The object is BIG for the shelf: "
        "it reaches up about 900 pixels above the board, nearly to the top of the picture, and stands firmly on the middle of the board, with a small dark contact shadow on the board only. "
        "Nothing else is on the shelf. "
        "The background stays completely flat, even, pure magenta (#FF00FF): "
        "no wall, no shadow on it, no reflection of it; "
        "it shows cleanly through every gap. "
        "The LAST image shows ONLY the art style, the line weight and the camera angle: "
        "do not draw its furniture. "
        "The other image shows WHAT stands on the shelf: "
        "keep its character, but not its drawing style. "
        + _HAND, "glass-1", _card("the-revelers-mask"), "style-wall"),
    "painting-1": _piece(
        "Edit the first image, a gilded picture frame with a landscape painting in it, on a flat pure magenta background. "
        "Keep the frame, its carving, its dark side, its outlines, its size, position and slant, and the magenta background EXACTLY as they are. "
        "Repaint ONLY the landscape inside the frame, as one finished, calm, old oil painting. "
        "The smeared bands in it are damage: "
        "paint over them completely. "
        "The scene keeps its layout: "
        "a pointed, snow-capped blue mountain with rugged, natural ridges in the distance, left of the middle, with a lower peak beside it; "
        "a tall, weathered pale gray rock cliff at the right with a few dark green trees; "
        "a steep dark blue-gray cliff at the left edge; "
        "a green valley with one river that winds toward the viewer in soft, round S-curves; "
        "round dark green bushes along the bottom; "
        "a pale blue sky with one cream cloud. "
        "All edges in the landscape are natural and irregular: "
        "no straight lines, no zigzags, no hard geometric shapes, no thick black outlines inside the scene. "
        "Separate the shapes by color and tone, with only a few thin, dark, broken ink lines on rocks and bushes. "
        "Flat, muted, slightly dusty color with soft paper texture and crisp two-tone shadows. "
        "The second image shows the same landscape on the item's card: "
        "take the character of its rocks, mountain and river, but simpler, because the painting is seen small. "
        "No text, no letters, no people, no glass, no shine. ", "plan-painting3", _card("gilded-painting")),
}

_BLOCKS = (
    "Finish the FIRST image, a rough block model on a flat magenta background, as one real, richly drawn object. Keep the position, size, proportions and angle of every block EXACTLY; the flat shapes are only placeholders for the real things described below. "
    "The background stays completely flat, even, pure magenta (#FF00FF): no wall, no floor, no shadow on it, and none of it reflects in the object. "
    "The second image shows WHO or WHAT it is: take its character and its ornament from there, but not its drawing style. The third image shows ONLY the art style, the line weight and the camera angle: do not draw its furniture. "
)

display_round_19 = {
    "moth-2": _piece(
        _BLOCKS +
        "The object: a very large, dark moth in front of a lit table lamp on a small round side table. It is seen very small in the game, so the moth must be the first thing one sees: a big, dark, wide-winged shape against a bright shade. "
        "The moth: seen from its back, wings spread wide, far wider than the lampshade. The forewings are dark, dusty slate blue with a few fine cream veins, a narrow cream outer border and ONE large round cream eyespot with a dark blue center on each; "
        "the smaller hindwings are deep navy blue with pale crescent marks. A thick, furry cream body and two big feathery cream antennae. A real, quiet moth: small dark eyes, no face. A heavy ink outline runs around the whole moth. "
        "The lampshade: smooth parchment, lit from inside, a strong warm amber that is palest in the middle, with a thin dark brass rim at the top and the bottom; no pattern, no rays, and no glow outside the shade. "
        "The lamp has a short, aged brass stem and a round brass foot. The table: dark walnut, a round top seen as a wide ellipse, one turned leg and three curved feet. "
        + _HAND, "plan-moth", _card("mystical-moth"), "style-floor"),
    "glass-2": _piece(
        _BLOCKS.replace("a rough block model", "a rough block model standing on a finished wooden wall shelf") +
        "The shelf stays as it is: same wood, brackets, outlines and angle; only paint the wood grain over the flat brown patch in its middle. "
        "The object: a big detective's magnifying glass that leans back against the wall behind the shelf, its handle slanting down to the lower left with the round end of the handle on the board. It is seen very small in the game, so its plain, dark shape must be clear at a glance: one big thick ring and one stout slanting handle. "
        "The ring is thick, DARK teal enamel, nearly black-green, with one narrow bronze-brass band along its inner edge. The handle is the same dark teal with bronze-brass bands and a heavy, round bronze-brass end; two small brass scrolls at the neck. "
        "The small dark ring at the left is a second, smaller lens fixed to the big ring. The gray lumps are small, solid, pale pewter cloud scrolls fixed close to the ring. "
        "The big lens is one clear, even, very pale blue-gray with only two short curved white highlights at the upper left, no reflections of things: it is glass, not a mirror. "
        "A small dark contact shadow lies on the board under the handle's end. "
        + _HAND, "plan-glass", _card("detectives-magnifying-glass"), "style-wall"),
    # moth-2 kept the straight edges of the block model.
    "moth-3": _piece(
        "Edit this image. Keep everything exactly as it is, the lamp, the glowing amber shade, the moth's body, antennae, colors, veins and eyespots, the ink, the position and the size, and the flat pure magenta (#FF00FF) background. Change only two shapes. "
        "1. The outline of the moth's wings: now it is made of straight lines with hard corners. Redraw it as a real moth's: the front edge of each forewing is a long, gently arched curve to a softly pointed tip, the outer edge is softly scalloped, and the hindwings are full and round with a wavy edge. The wings stay as large, as wide and as dark, with the same cream border and heavy ink outline. "
        "2. The three feet of the table: now they are straight boards. Redraw them as graceful, curved, turned-out feet with small rounded toes, like the feet of an old tripod table, equally long and standing on the same level floor. "
        "No glow outside the shade, no shadow on the background, no text.", "moth-2"),
    "dragon-2": _piece(
        "Edit the FIRST image, a small dragon sitting on a telescope, on a flat magenta background. Keep the dragon, its pose, face, wings and ink, and the telescope's position, size and angle exactly as they are. Change only two things. "
        "1. The telescope's foot: the plain stepped ellipses at the bottom are placeholders. Finish them as one stout, low column on a round, stepped foot of dark, aged brass and iron that lies FLAT on the floor and is seen from high above: wide, round ellipses, exactly as wide and as tall as the placeholders. The column joins the tube above it and stands in the middle of the foot. "
        "2. The white tube is too bright. Paint it as old, matte, dusty enamel, a dull, darkish parchment tan, clearly darker than the dragon's cream belly, with a darker brown shadow along its lower half and no white shine. The brass bands are dark, aged brass. "
        "The background stays completely flat, even, pure magenta (#FF00FF): no shadow on it, no stray lines under the foot. The second image shows ONLY the art style and the high camera angle, as at the round table in it: do not draw its furniture. "
        + _HAND, "plan-dragon", "style-floor"),
    "cloak-2": _piece(
        _BLOCKS +
        "The object: a hooded cloak that hangs FLAT against a wall like a tapestry, on display, from TWO brass hooks on a short, dark walnut rail. One hook holds each shoulder. Nobody is in it: no body, no shoulders, no roundness, no wide skirt; the cloth is a flat, heavy, empty panel with long, straight, vertical folds. "
        "Keep from the second image: heavy cream cloth, a deep slate-teal hood and crossed collar, one round clasp at the breast, the front edge with a teal stripe, and along the hem a wide woven band of pictures (brown pines, blue waves, a small teal dragon, a golden beast) between teal stripes; the pictures are few, large and dark enough to be seen from afar. "
        "The empty hood is limp and pressed flat, its point resting on the rail between the hooks, with only a narrow dark opening. "
        "It hangs on the room's LEFT wall, which recedes to the upper right: the rail, the shoulders and the hem all rise to the right at 30 degrees, exactly as in the block model, and every fold hangs straight down. The wall itself is not drawn. "
        + _HAND, "plan-cloak", _card("cloak-of-the-story-weaver"), "style-wall"),
    "mask-2": _piece(
        "Edit the first image, a mask on a wooden head on a small wall shelf, on a flat magenta background. Keep the mask, its angle, size, colors and ink, its two black tassels, the shelf and its brackets exactly as they are. "
        "Remove the round wooden head, its neck and its foot completely. In their place the mask is carried by a plain, slim display stand, almost black iron: one thin, straight post that rises from a small, flat, round iron foot in the middle of the board and ends hidden behind the mask. Nothing of the stand shows above or beside the mask. "
        "Where the head was, there is now only the flat magenta background, right up to the outline of the mask. Behind the mask's two eye holes it is dark, nearly black. The cord at the side of the mask hangs down loosely with the tassel. A small dark contact shadow lies on the board only. "
        "The mask has a heavy ink outline all around. The background stays completely flat, even, pure magenta (#FF00FF). No text.", "mask-1", _card("the-revelers-mask")),
    # cloak-2 hangs flat, but reads as a curtain: the hood is lost. So this one starts from round 18's cloak again.
    "cloak-3": _piece(
        "Edit the FIRST image, a hooded cloak hanging from a wall rail, on a flat pure magenta (#FF00FF) background. It must stay plainly the same hooded cloak: same colors, same big slate-teal hood with its point and dark opening, same crossed collar and round clasp, same teal front edge, same picture hem, same ink. "
        "The problem: it looks as if an invisible person wears it. Make it an EMPTY cloak that hangs on display from TWO brass hooks: "
        "1. The rail is a little longer and slants up to the right at 30 degrees as now. The middle hook is gone. The cloak hangs from the two outer brass hooks, one at each shoulder: the teal collar is pulled up into a small peak at each hook, and between the two hooks its edge sags a little. "
        "2. The hood is empty and limp: it lies flat against the wall between the hooks, its soft point just over the rail, its opening collapsed to a narrow, soft, dark fold. "
        "3. Below, the cloth hangs flat and straight down from the two hooks like a heavy curtain, in long parallel vertical folds, with no rounded shoulders, no body and no bell shape: the hem is only a little wider than the shoulders, and it rises to the right at the same 30 degree slant as the rail. "
        "4. The band of pictures along the hem is a little taller, and its trees, waves, teal dragon and golden beast are larger and darker. "
        "The whole thing, rail and hem included, lies well inside the picture with magenta all around. The second image shows the same cloak on its card. The third image shows ONLY the line weight and style: do not draw its furniture. "
        "No wall, no shadow on the background, no glow, no text.", "cloak-1", _card("cloak-of-the-story-weaver"), "style-wall"),
}

# Round 20: the maintainer's answers to round 19. The glass is smaller, has no clouds and stands in a holder; the moth is seen
# at an angle, at an old lamp instead of a modern shade.
display_round_20 = {
    "glass-3": _piece(
        _BLOCKS.replace("a rough block model", "a rough block model standing on a finished wooden wall shelf") +
        "The shelf stays as it is: same wood, brackets, outlines and angle; only paint the wood grain over the flat brown patch in its middle. "
        "The object: a detective's magnifying glass held upright on display by a small, plain stand. It is seen very small in the game, so its plain, dark shape must be clear at a glance: one thick round ring and one stout handle that slants down to the lower left and ends free in the air above the board. "
        "The stand is almost black iron, slim and simple: a small, flat, round foot lying on the middle of the board, seen from above as an ellipse, one thin, straight post, and at its top a small open cradle, a two-pronged fork that grips the neck of the glass between ring and handle. Nothing else of the stand shows. "
        "The ring is thick, DARK teal enamel, nearly black-green, with one narrow bronze-brass band along its inner edge. The handle is the same dark teal with a bronze-brass neck and a heavy, round bronze-brass end. "
        "The small dark ring at the left is a second, smaller lens fixed to the big ring. "
        "There are NO clouds, no scrolls, no swirls and no ornaments around the ring, although the second image has them. "
        "The big lens is one clear, even, very pale blue-gray with only two short curved white highlights at the upper left, no reflections of things: it is glass, not a mirror. "
        "A small dark contact shadow lies on the board around the stand's foot. "
        + _HAND, "plan-glass3", _card("detectives-magnifying-glass"), "style-wall"),
    "moth-4": _piece(
        "Draw exactly ONE object alone in the middle of a completely flat, even, pure magenta (#FF00FF) background, filling about 88 percent of the picture's height. No floor, no wall, no shadow on the background, no frame. "
        "The object: a big moth that has settled on an old brass oil lamp, which stands on a small, round, turned-wood stand. It is seen very small in the game, so the moth is the first thing one sees: large, dark wings against the lit glass. "
        "THE MOTH is the one in the first image: the same dark, dusty slate-blue forewings with fine cream veins, a narrow cream border and one large round cream eyespot with a dark blue center on each; the same smaller, deep navy hindwings with pale crescent marks; the same thick, furry cream body and two feathery cream antennae. "
        "But it is turned: NOT flat, NOT symmetrical, NOT facing us. It is seen at a clear three-quarter angle from above. It clings to the upper right side of the lamp's glass chimney; its body points diagonally up to the left, toward the flame. "
        "Its wings are half raised and open: the near wing pair, on the right, is spread wide toward us and shows its whole broad face; the far pair, on the left, is strongly foreshortened, narrower, and partly behind the body and the chimney. The wings are almost as wide as the stand's table top is, about twice as wide as the lamp. "
        "THE LAMP is Victorian: a round, squat, aged brass oil font on a stepped brass foot, a brass burner collar with a small wick wheel, and a tall, clear glass chimney with a soft bulge, open at the top, with one warm orange flame inside; the glass is pale amber from the flame. NO lampshade of any kind. "
        "THE STAND is dark walnut: a small, round top seen from above as a wide ellipse, one turned leg and three graceful, curved feet with rounded toes on one level floor, like the round table in the second image. "
        "From top to bottom: chimney and moth take the upper half, the lamp's brass font and foot a little, the stand the lower two fifths. "
        "The second image shows ONLY the art style, the line weight and the high camera angle: do not draw its furniture. The third image is the moth's card, for its character only: not its white wings, not its big eyes. "
        + _HAND, "moth-3", "style-floor", _card("mystical-moth")),
    # The same moth at the second old lamp, so that only the lamp is chosen.
    "moth-5": _piece(
        "Edit the FIRST image, a moth on an oil lamp on a small round table, on a flat pure magenta (#FF00FF) background. Keep the moth exactly as it is: its place, size, angle, wings, colors, eyespots, body, legs, antennae and ink. Keep the table exactly as it is. "
        "Change only the lamp: remove the oil lamp completely, with its glass chimney, burner, wheel, brass bowl and foot. In its place stands an old candle lantern. "
        "THE LANTERN: a sturdy, square, upright hand lantern of dark, aged brass and black iron, about as tall as the oil lamp was and clearly wider than its chimney, about as wide as its brass bowl. It is turned so that one corner points toward us and two of its sides are seen, from above. "
        "It has a square, stepped base that stands flat on the middle of the table, four slim corner posts, plain, clear panes, a small, pierced, pyramid-shaped roof with a round vent cap, and a ring handle on top that leans to the left. Inside stands one short, thick cream candle with one warm orange flame; the panes are pale amber from the flame, brightest in the middle, and not pink. "
        "The moth clings with its front legs to the lantern's right front corner post, before the lit panes. "
        "The second image shows ONLY the art style and the line weight: do not draw its furniture. "
        "The background stays completely flat, even, pure magenta (#FF00FF): no glow outside the lantern, no shadow on the background, no text. "
        + _HAND, "moth-4", "style-floor"),
}


# Task A4 of the Hall of Whispers: eight more pieces. sketch_pieces.py lays the cards of the three flat ones on the wall first.
_CARD_ON_WALL = (
    "Redraw the FIRST image, a rough collage on a flat magenta background, as one real, richly painted object. Keep its position, size, outline and slant EXACTLY. "
    "It hangs flat on the room's LEFT wall, which recedes to the upper right: every line that runs along the wall rises to the right at 30 degrees, and every vertical line stays vertical. The wall itself is not drawn. "
    "The background stays completely flat, even, pure magenta (#FF00FF): no wall, no shadow on it, and none of it reflects in the object. "
    "The second image is the object's card: it shows WHAT it is, not the drawing style. The LAST image shows ONLY the art style and the line weight: do not draw its furniture. "
    "It is seen very small in the game, so its large shapes must be plain and clear at a glance: fewer, larger and bolder details than on the card. "
)
_ON_LEFT_WALL = (
    "It hangs on the room's LEFT wall, which recedes to the upper right: every line that runs along the wall rises to the right at 30 degrees, and every vertical line stays vertical. The wall itself is not drawn. "
)

display_round_a4 = {
    "chart-1": _piece(
        _CARD_ON_WALL +
        "The object: a star navigator's chart, an old sea chart of the night sky on thick parchment, hung between two slim, dark walnut rods with small brass end caps. "
        "A cream parchment border with a thin double bronze line and one round bronze ornament in each corner; inside it a DEEP, dark navy night sky, framed by dusty teal and cream clouds. "
        "In the middle ONE large, bold, eight-pointed compass star in pale gold. Around it only about a dozen gold stars, clearly larger than on the card, joined by a few thin gold constellation lines, and one small bronze planet. "
        "The parchment's edges are a little worn. "
        + _HAND, "plan-chart", _card("star-navigators-chart"), "style-wall"),
    "medallion-1": _piece(
        _CARD_ON_WALL +
        "The object: a large medallion of honor hanging from one short brass wall peg by a broad, dusty slate-blue ribbon. The ribbon is one loop: it lies over the peg, and both halves run straight down and close together to the ring at the top of the medallion. The loose, floating piece of ribbon in the collage is only a placeholder for it. "
        "The medallion: a thick, round, carved rim of dark, aged bronze with a few big scrolls and a knob at each side, and in the middle a large, plain, cream enamel disc with ONE big open book on it, its pages cream, its cover and outline dark navy, and one small golden fleur-de-lis above the book. "
        "The book is wide, bold and heavily outlined, the first thing one sees. Two short, swallow-tailed ribbon ends, slate blue with a gold edge, hang straight down from below the rim. "
        + _HAND, "plan-medallion", _card("literary-medallion"), "style-wall"),
    "key-1": _piece(
        _CARD_ON_WALL +
        "The object: a very large, ornate old key, mounted on a tall, dark walnut plaque. The plaque is a flat board with a simple molded edge and a small brass nail in each corner; its middle is very dark. "
        "The key hangs upright on it, held by two small brass hooks under its bow: pale, bone-silver metal, so that it stands out brightly from the dark wood. "
        "Keep what makes it this key: the open, heart-shaped bow of two scrolls with one big dark teal gem in its middle and a small gemmed crown on top, a collar of small leaves, a stout, straight shaft with a few teal inlays, and at its lower end one large square bit, pierced with a pattern of leaves, pointing left. "
        "The shaft and the bow are thick and simple. "
        + _HAND, "plan-key", _card("key-of-the-archive"), "style-wall"),
    "lantern-1": _piece(
        _ALONE +
        "The object: the lantern from the character picture, hanging from a wall bracket. "
        "THE BRACKET is black wrought iron: a tall, narrow back plate that lies flat on the wall, at the left of the picture, and one strong arm with a single scroll under it. The arm stands straight out from the wall, so it runs from the plate to the LOWER RIGHT, falling at 30 degrees. The lantern hangs from the arm's end by one short iron ring, straight down and clear of the plate. "
        "THE LANTERN: keep what makes it this one: a tall, six-sided lantern of dusty, dark blue enamel, with a stepped, pagoda-like roof whose bone-gray corner beams jut out and curl up, a tapering, carved lower end with a small knob, and tall panes. "
        "Each pane is LIT from inside, a warm, pale amber, brightest in the middle, and on the front pane is one plain, dark crescent moon. The panes are large: they take up most of the lantern's body. The light stays inside the panes. "
        "It is seen from above, so the top of the roof shows. Lantern and bracket together are about as high as 1.6 times their width. "
        + _ON_LEFT_WALL + _HAND, _card("lantern-of-foresight"), "style-wall"),
    "scale-1": _piece(
        "Edit the first image, a small, empty wall shelf on a flat magenta background. Keep the shelf and its brackets exactly as they are: same position, size, angle, wood, outlines; only paint the wood grain over the flat brown patch in its middle. Put the object below on it. "
        "The object: a pair of balance scales, an old weighing scale, from the character picture. Keep what makes it this one: "
        "a stout, straight column of dark teal enamel with bronze rings, on a round, stepped, dark stone foot; across its top a beam of brown wood that ends at each side in the head of a dragon, dusty violet-gray, with horns and a closed mouth, looking outward; "
        "from each dragon's head hangs one round, shallow bowl of pale teal metal on three thin, dark chains. "
        "The beam runs along the wall like the shelf does, so it rises to the right at 30 degrees: the left bowl hangs lower and the right bowl higher, and each bowl is seen from above as a wide ellipse. The left bowl holds one small, thick, closed red book, the right bowl is empty. "
        "It is seen very small in the game, so its shape must be clear at a glance: a thick column, a thick beam, big dragon heads, two big bowls that hang free with open space between them and the column. "
        "The object is BIG for the shelf: it reaches up about 900 pixels above the board, and its beam is about as long as the board. It stands firmly on the middle of the board, with a small dark contact shadow on the board only. Nothing else is on the shelf. "
        "The background stays completely flat, even, pure magenta (#FF00FF): no wall, no shadow on it, no reflection of it; it shows cleanly through every gap, also between the chains. "
        "The LAST image shows ONLY the art style, the line weight and the camera angle: do not draw its furniture. The second image shows WHAT stands on the shelf: keep its character, but not its drawing style. "
        + _HAND, "plan-shelf-empty", _card("the-bookwyrms-scale"), "style-wall"),
    "fox-1": _piece(
        _ALONE +
        "The object: the fox from the character picture, sitting beside its wooden signpost at a crossroads. Keep what makes it this fox: "
        "a natural, slender adult red fox, sitting upright, its head raised and turned to the right, looking up at the signs; a thick, ragged cream ruff, dark brown legs, large pointed ears, and a big, bushy tail with a cream tip curled around its feet to the left. One front paw rests on the post. "
        "The coat is a strong, dusty rust orange, so that it stands out from gray stone and from brown wood. Small, dark, calm eyes. "
        "THE SIGNPOST: one stout, slightly crooked post of weathered, pale brown wood, only a little taller than the fox's raised head, with two thick, plain arrow boards at its top: the upper one points right, the lower one points left. The boards are empty: no writing. "
        "Both stand on ONE low, flat, round slab of gray stone with a little dry grass at the post's foot; the slab lies flat on the floor and is seen from high above as a wide ellipse with a plain, clear edge. "
        "The fox is the largest part of the picture: a clear, simple shape. "
        + _HAND, _card("the-crossroads-fox"), "style-floor"),
    "herb-dragon-1": _piece(
        _ALONE +
        "The object: the dragon from the character picture, sitting like a dog. Keep what makes it this dragon: "
        "a wingless, stocky, dusty teal-green dragon with a long, upright neck, its throat and chest covered with large, cream, leaf-shaped scales; a calm, blunt head in profile, looking right, with a crest of cream leaves and twigs of sage swept back from it like horns; "
        "herbs grow from its shoulders and back: one big cluster of lavender-violet blossoms, a few large sage leaves, and one bunch of cream berries; a tail that ends in leaves, curled forward around its feet at the left. "
        "Small, dark, half-closed eyes. The herbs are few, large and bold, not many small ones, and they stay close to the body so that the outline is compact and clear. "
        "The body is a medium green-teal, clearly lighter than black, so that it can be seen in a dark room. It is as big as a medium dog. "
        "It sits directly on the floor, on all four feet, seen from above; there is no disc, no plate and no ground below it. "
        + _HAND, _card("herb-dragon"), "style-floor"),
    "coffee-1": _piece(
        _ALONE +
        "The object: the coffee elemental from the character picture, a small spirit made of living coffee, rising out of a huge, wide, round coffee cup that stands on its saucer on the floor. "
        "THE SPIRIT: keep what makes it this one: a slender, humanlike figure made entirely of flowing dark coffee, with swirls of caramel and cream running through it, a smooth, calm, almost blank face with two small eyes, and hair of coffee that curls upward like steam. "
        "From the waist down it is no body at all, only one thick, twisting pillar of coffee that rises from the cup. Its arms hang a little away from its sides, with open hands. The chest is smooth liquid, without anatomy. "
        "The coffee is a rich, warm, medium brown with broad cream swirls, lighter than the dark outlines, so that it can be seen in a dark room. "
        "Two or three short, solid, curled wisps of pale blue-gray steam rise close beside its shoulders; they are opaque, outlined shapes that touch the figure. No loose drops, no beans in the air, no puddles. "
        "THE CUP: matte, cream-colored stoneware with one dark teal band and one round handle at the right; its wide mouth is seen from above as a wide ellipse full of dark coffee; the round saucer lies flat on the floor. "
        "The cup with its saucer is the lower third of the height, the spirit the upper two thirds. "
        + _HAND, _card("coffee-elemental"), "style-floor"),
    # medallion-1 copied the card's fine scrolls and looked tilted on the wall; a frame explains the slant.
    "medallion-2": _piece(
        _CARD_ON_WALL.replace("a rough collage", "a rough block model") +
        "The object: a medallion of honor in a shallow display frame. THE FRAME: tall, plain, dull aged gold with one simple molding and a thin dark side, as heavy as the outlines around it. Inside it lies flat, matte, deep wine-red velvet, empty but for the medallion. "
        "THE MEDALLION hangs flat on the velvet from one short, broad, dusty slate-blue ribbon that is pinned at its top with a small brass pin; two short, swallow-tailed ribbon ends with a thin gold edge show below it. "
        "It is a thick, round rim of dark, aged bronze with only eight big, simple scrolls carved around it, and in its middle a large, plain, cream enamel disc with ONE big open book: cream pages, a thick dark navy cover and outline. One small golden fleur-de-lis above the book. Nothing else on the disc. "
        "Frame, medallion and book all slant with the wall, exactly as in the block model. No glass, no shine. "
        + _HAND, "plan-medallion2", _card("literary-medallion"), "style-wall"),
    # lantern-1's arm ran along the wall, so the lantern would have hung inside it.
    "lantern-2": _piece(
        "Edit the FIRST image, a lantern on a rough sketch of a wall bracket, on a flat pure magenta (#FF00FF) background. Keep the lantern exactly as it is: its place, size, shape, colors, lit panes and ink. Only make the little engraved squiggles on its two lower side corners plain and smooth, and give all its outlines the heavier line weight of the second image. "
        "Finish the bracket, the flat black shapes, as real black wrought iron, exactly in the same place, size and angle: a tall, narrow plate that lies flat on the wall, with two rivets; one strong, straight arm that comes out of the plate toward us and falls to the LOWER RIGHT, ending in a small hook that holds the lantern's ring; and one simple scroll below it between arm and plate. "
        "The small black specks left of the lantern are dirt: remove them. The second image shows ONLY the art style and the line weight: do not draw its furniture. "
        "The background stays completely flat, even, pure magenta: no wall, no glow outside the panes, no shadow on it, no text.", "plan-lantern", "style-wall"),
    # herb-dragon-1 kept the card's thin lines and loose sprigs, which turn to dust on a phone.
    "herb-dragon-2": _piece(
        "Edit the FIRST image, a dragon with herbs, on a flat pure magenta (#FF00FF) background. It stays plainly the same dragon: same pose, same place and size, same blunt head in profile, cream scaled throat, cream crest, teal-green body and leafy tail. Change only this: "
        "1. INK: it is drawn with thin lines. Give it the confident near-black ink of the second image, thick around the whole silhouette and thinner inside. "
        "2. SCALES: the throat and chest have about half as many cream scales, each twice as large. "
        "3. HERBS: remove every thin, loose sprig, stalk and twig that sticks out from the body, on the head, the back, the tail and by the feet. In their place: three broad sage leaves swept back from the head like a horn, one big, round clump of lavender-violet blossoms on the shoulder with two broad sage leaves behind it, and one bunch of about eight large cream berries under it. At the left side of the neck, one smaller clump of the same blossoms. "
        "4. The feet stand flat on a level floor seen from high above; there is no line and no ground under them. The eye is small, dark and half closed. "
        "The second image shows ONLY the art style, line weight and muted color: do not draw its furniture. The background stays completely flat, even, pure magenta: no shadow on it, no text. "
        + _HAND, "herb-dragon-1", "style-floor"),
    # coffee-1 was a muscular man with white eyes: small on a phone, and eerie in a cozy room.
    "coffee-2": _piece(
        "Edit the FIRST image, a spirit of coffee rising out of a cup, on a flat pure magenta (#FF00FF) background. Keep the cup, its teal band, its handle, the saucer, the coffee in it, and the spirit's place, height and colors exactly as they are. Change only the spirit: "
        "1. It is made of flowing liquid, not of muscles: remove the chest, belly and arm muscles. Its shoulders are narrower and round, its body one smooth, thick, twisting pour of coffee with three or four broad cream and caramel swirls that run from the shoulders down into the cup. "
        "2. The head is a third larger, a smooth, rounded face with two small, calm, closed eyes, drawn as two short dark curves, and a faint, gentle smile; its hair is one thick, upward curl of coffee, like a flame. "
        "3. The arms are thicker, smooth and shorter, and flow into simple hands; both rest on the cup's rim, left and right. "
        "4. The thin wisps of steam and all loose drops are gone. Instead ONE thick, opaque, pale blue-gray curl of steam rises behind each shoulder, with a dark outline, touching the shoulder. "
        "The second image shows ONLY the art style and the line weight: do not draw its furniture. The background stays completely flat, even, pure magenta: no shadow on it, no text. "
        + _HAND, "coffee-1", "style-floor"),
    # coffee-2 read as a bare person in a bath: skin-colored, with a real chest and arms.
    "coffee-3": _piece(
        "Edit the FIRST image, a figure rising out of a coffee cup, on a flat pure magenta (#FF00FF) background. Keep the cup, its teal band, its handle, the saucer and the coffee in the cup exactly as they are: same place, size and ink. "
        "Replace the figure completely. It must NOT look like a person: no skin, no neck, no chest, no waist, no real arms, no fingers. It is a small coffee ELEMENTAL, a living wave of coffee: "
        "one thick, smooth, twisting column of DARK roasted coffee, deep espresso brown, rises from the cup, widest at the bottom, narrows a little and ends in a large, rounded, drop-shaped head whose tip curls over to the right like the crest of a wave. "
        "Broad swirls of cream and caramel, like milk poured into coffee, wind around the whole column and across the head. "
        "In the head are two calm, glowing cream eyes, simple half-moon shapes, and no other face. "
        "Two short, thick arms of flowing coffee, like two small waves, grow out of the column and curl up and outward, each ending in a rounded curl. "
        "ONE thick, solid, opaque, pale blue-gray curl of steam with a dark outline rises from the coffee behind it at the left, touching the column. No loose drops, no thin wisps. "
        "The figure is as tall as the old one and stands in the middle of the cup. The second image shows WHO it is on its card, for its swirling, dark, steaming character only: not its human body, not its style. "
        "The third image shows ONLY the art style and the line weight: do not draw its furniture. The background stays completely flat, even, pure magenta: no shadow on it, no text. "
        + _HAND.replace("no glow", "no light around it"), "coffee-2", _card("coffee-elemental"), "style-floor"),
    # The maintainer: the chart hangs from a string at both ends with a nail in the center; the fox is a familiar, not a statue:
    # no base, no signpost, maybe the sign in its mouth.
    "chart-2": _piece(
        "Edit the FIRST image, an old star chart between two wooden rods, on a flat pure magenta (#FF00FF) background. Keep the chart, its picture, its border, both rods and their brass caps EXACTLY as they are: same place, size, slant, colors and ink. "
        "A cord and a nail are roughly sketched above it. Finish ONLY these, in exactly the same place: "
        "a twisted, tan hemp cord, plainly visible and as thick as sketched, with a dark ink outline; it is tied with a small knot around each end of the UPPER rod, just inside the brass cap, and runs from both ends, pulled straight and tight by the weight, up to ONE big, round-headed, aged brass nail, over which it hangs. "
        "Nothing else changes and nothing is added. The second image shows ONLY the art style and the line weight: do not draw its furniture. "
        "The background stays completely flat, even, pure magenta, also between cord and rod: no wall, no shadow on it, no text.", "plan-chart2", "style-wall"),
    "fox-2": _piece(
        _ALONE +
        "The object: a LIVING fox, a familiar that walks about in the room, carrying a small wooden sign in its mouth. "
        "It is the same animal as in the first image: a natural, slender adult red fox with a strong, dusty rust orange coat, a thick, ragged cream ruff and cream throat, large pointed ears that are pale inside, dark brown legs, small, dark, calm eyes, and a big, bushy tail with a cream tip. "
        "NEW POSE: it has just trotted up and stops: it STANDS on its own four feet, its body in three-quarter view facing to the lower right, one front paw lifted, the tail swept out behind it to the left in a soft curve, the head raised and turned a little toward us, ears up, alert and friendly. "
        "In its mouth, held across between its teeth, is ONE small, thick arrow board of pale, weathered wood, like one board of the signpost in the first image, broken off it: about as long as the fox's head with its ears is high, pointing to the right, clearly lighter than the fur, with a heavy dark outline, held clear of the chest so that its arrow shape is plain. The board is empty: no writing. The eyes and the nose stay free above it. "
        "There is NO signpost, NO post, NO stone, NO slab, NO grass, NO ground of any kind: three paws stand directly on an invisible level floor, seen from high above, and the magenta reaches right up to the paws. "
        "It is seen very small in the game: a clear, simple outline. Fewer, larger tufts of fur than in the first image. "
        + _HAND, "fox-1", "style-floor"),
    # On a phone the arrow is only a pale bar, so the maintainer gets the same fox without it to choose from.
    "fox-3": _piece(
        "Edit the FIRST image, a fox with a wooden arrow board in its mouth, on a flat pure magenta (#FF00FF) background. Remove ONLY the wooden board. "
        "Where it was, draw what it hid: the fox's muzzle with its mouth gently closed, a white chin and cheeks, and the cream ruff on its throat and chest; beside the head, where the board stuck out, is only the flat magenta background. "
        "Everything else stays EXACTLY as it is: the fox's place, size, pose, eyes, ears, fur, legs, lifted paw, tail, colors and ink. "
        "The background stays completely flat, even, pure magenta: no ground, no shadow on it, no text.", "fox-2"),
}


# After round 20 the raven, the moth and the dragon got new sizes. That is done in export_pieces.py; no picture was made for it.

# Round 21: hanging plants for The Soaking in Nature, in place of the pots on the floor. export_plants.py cuts and hangs them.
# The style pictures are crops of the finished room.
_PLANTS = ".superpowers/heart-of-the-library/source/plants/"
plants_round_21 = {
    "plants-1": {
        "prompt": (
            "Draw exactly FOUR separate hanging plants side by side in one row on a completely flat, even, pure magenta (#FF00FF) background. Wide, clean magenta gaps lie between them: no leaf, chain or shadow of one touches another. "
            "Nothing else: no wall, no ceiling, no hook, no bracket, no shelf, no shadow on the background, no frame. The magenta shows cleanly through every gap between leaves and chains, and none of it reflects in the plants. "
            "Each plant hangs perfectly still and straight. Its three chains or cords rise from the rim of the pot and meet in one small iron ring; from that ring ONE single vertical chain or cord goes straight up and ends, cut off, at the same height near the top of the picture. "
            "They are seen very small in a game, so each has a simple, bold silhouette: FEW, LARGE leaves in clear clumps, not hundreds of tiny ones. The pots are clearly visible, not buried in leaves. "
            "From left to right: "
            "1. A big, full Boston fern in a round, shallow basket of dark woven willow with a black iron rim, on black iron chains. Its long fronds arch out to all sides and hang down below the basket. The widest of the four. "
            "2. English ivy in a plain, aged terracotta pot that sits in a net of knotted, tan hemp cord. Dark green, lobed leaves; four strands of different lengths trail far below the pot. "
            "3. A heartleaf vine in a round, tarnished brass bowl on thin brass chains. Large, plain, heart-shaped leaves in a lighter, yellowish olive green; three long strands trail far down, one much longer than the others. "
            "4. A small, light fern with a few drooping fronds and one trailing strand of ivy, in a small, dark slate-blue glazed clay pot on black iron chains. The narrowest of the four. "
            "The greens are natural and a little warm and light on their upper sides, so that they stand out from a dark green wall; the undersides are deep, dark green. No flowers. Old, Victorian, nothing modern, no plastic, no macrame patterns. "
            "The first image shows the art style, the line weight, the greens and the high camera angle: draw the leaves like the potted fern and ivy in it, but do not draw its furniture. The second image shows how the room draws chains and metal: do not draw its chandelier or wall. "
            + _HAND.replace("the red armchair", "the armchair").replace("the round table in the room picture", "the potted plants in the first image: one looks down into each pot, whose rim is a wide ellipse")
        ),
        "reference_image": [_PLANTS + "style-plants.png", _PLANTS + "style-ceiling.png"],
        "model": "gemini-nano-banana-3", "aspect_ratio": "4:3", "image_size": "2K",
    },
}


# Round 22: the Cursed Tome, room 4 of the Shadow Quarter. The finished room is the picked concept with two close-ups drawn again:
# finish_cursed_tome.py sketches the changes, and lays only the changed parts back into the whole room.
# The statue is described in words only; no other artist's picture is ever a reference.
_TOME = ".superpowers/heart-of-the-library/source/cursed-tome/"
_TOME_KEEP = (
    "Same camera, framing, scale and drawing: every edge that is not named below stays exactly where it is, to the pixel. Same art style: bold black ink outlines of the same weight, muted matte color, crisp two-tone shadows, fine paper grain. "
    "No people, no animals, no bottles, jars or flasks, no text, letters or symbols. No cobwebs, dust or damage. "
)
cursed_tome_round_22 = {
    "right-1": {
        "prompt": (
            "Edit the image, a close-up of a game room in which some pieces were pasted in roughly. Finish the pasted pieces so that they look originally drawn. " + _TOME_KEEP +
            "1. THE STATUE on the plinth, a hooded stone warden with an empty dark hood, a crown of branches and one raised palm, stands exactly where it is pasted, at that size. Draw its outlines clean and whole. "
            "Its tall staff, with one plain open ring at the top, is thick, solid, nearly BLACK iron with a thin light edge, upright, held in the hand, its foot resting on the plinth. "
            "The whole staff, from ring to foot, stands in front of plain, evenly lit gray stone wall: a clear strip of bare wall lies between the staff and the dark wooden pilaster at its left, and between the staff's ring and the window. Through the ring one sees the gray wall. "
            "2. THE WALL behind the statue: replace every smear, blur and gray patch with the same plain stone blocks and dark mortar lines as around it, in straight continuous courses, with one soft shadow of the statue to its right. The pilaster's wood runs straight down to its base. "
            "3. THE PLINTH keeps its place and shape and is plain stone. The two lit candles stand firmly on its top, before the robe, each in its own small flat pool of wax; no wax hangs over the plinth's edge; only a small soft glow around each flame. "
            "4. THE BOOKCASE SHELF with the two lit candles: the candles are short and stout and stand upright well BACK on the shelf board, each on a small flat black iron saucer that lies completely on the board. A clear strip of the board's top shows in front of the saucers, and the board's front edge runs on unbroken before them. No wax hangs down. "
            "The books, the dark back of the case and the shelf boards around them are drawn clean. "
            "5. THE TOP OF THE BOOKCASE: three old human skulls and three lit candles stand on the flat wooden top BEHIND the low carved crest, in one row from left to right: skull, candle, skull, candle, candle, skull. They rest on the wood; the crest passes in front of them and hides only their lowest edge. No candle and no wax lies on or hangs before the crest. The crest and its pointed finials are whole and clean. "
            "The window, the raven's skull, the skull on the lower shelf, the hourglass, the feather, the books, the cupboards and the floor stay exactly as they are."
        ),
        "reference_image": _TOME + "plan-right.png",
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    },
    "left-1": {
        "prompt": (
            "Edit the image, a close-up of a game room in which some pieces were left rough. Finish them so that they look originally drawn. " + _TOME_KEEP +
            "1. THE SMALL ROUND TABLE beside the armchair is EMPTY: nothing at all stands or lies on it. Its whole round top is bare, polished dark wood with a little grain and one soft highlight, with the same rim, leg and feet as now. The floor and rug behind it are clean, with no glow. "
            "2. THE TWO STACKS OF OLD BLACK BOOKS at the front left stay where they are, at that size: three books in each, closed, plain, with clean, whole outlines and cream page edges on every side. The stacks stand firmly on the floor, with one dark contact shadow. "
            "On the left stack three lit black candles stand upright on the top cover, each in its own small pool of black wax that lies completely on the book. Around the flames lies one small, soft, round glow that fades to nothing: no hard edge and no pale rectangle. On the right stack rests the human skull, flat on the top cover. "
            "3. THE STONE FLOOR is clean: the dark smudges are gone, and the tiles and their joints run on straight. "
            "The armchair with its cushion and blanket, the round rug, the door, the cabinet's feet and the dark border stay exactly as they are."
        ),
        "reference_image": _TOME + "plan-left.png",
        "model": "gemini-nano-banana-3", "aspect_ratio": "1:1", "image_size": "2K",
    },
}


# Round 23: the Cursed Tome broken but swept, the two things to buy, the fixed atmospheres, the reader in this chair and two quest cards.
# ruin_cursed_tome.py makes the plan-*, ref-gramophone and style-tome pictures. Clutter is drawn over the finished ruin, later in this round.
_tome = lambda prompt, *refs, shape="1:1", size="2K": {
    "prompt": prompt, "reference_image": [_TOME + r + ".png" for r in refs],
    "model": "gemini-nano-banana-3", "aspect_ratio": shape, "image_size": size}
_TOME_ADD = (
    "Edit the image, a close-up of a game room in which flat, rough shapes were sketched. Finish only the sketched parts so that they look originally drawn; everything else, "
    "camera, framing, and the position, size, outline and color of every other object, stays exactly as it is. "
    "Same art style: confident near-black ink outlines of the same weight, crisp two-tone shadows, muted, softly textured color. No text, letters or symbols. "
)
_TOME_ALONE = (
    "Draw what is described below alone on a completely flat, even, pure magenta (#FF00FF) background. No floor, no wall, no shadow on the background, no frame. "
    "The magenta is only the background: none of it reflects in the objects, and it shows cleanly through every gap in them. "
)

cursed_tome_round_23 = {
    "ruined-1": _tome(
        "Edit the image. This is one frame of a before-and-after game: the camera, framing, room shape, outer border and the position, size and outline of everything that remains must match the image exactly. "
        "Same art style, ink outlines and line weight. Show the same room BROKEN, before its restoration, but SWEPT: the floor is bare and tidy between the furniture. "
        "There are NO cobwebs, NO rubble, NO stones, NO splinters, NO loose books, NO papers on the floor or anywhere. What is broken is plainly broken, so that each repair shows even on a phone: "
        "EVERY CANDLE stays where it is but is OUT: a shorter, burnt-down stub with a black wick. NO flame, no glow and no warm light anywhere: not on the furniture, the shelves, the wall sconces, the alcove step, the plinth or the floor. "
        "WALLS: the same neutral mid-gray stone blocks in the same courses, dull and dusty, with a few long cracks. On the left wall, high above the glass cabinet, ONE whole block has fallen out and leaves a dark hole; on the right wall, above the bookcase and right of the window, ANOTHER leaves a dark hole. "
        "FLOOR: the same flagstones, dull, several of them cracked across; two tiles near the front corner are broken with a dark chipped gap. "
        "THE GLASS CABINET at the left: both doors' glass is shattered with only jagged shards left in the frames; its right door hangs OPEN and crooked from one hinge; one shelf inside has slipped down at one end and its things have slid together. The skulls on its top stay. "
        "THE BOOKCASE at the right: two shelves have snapped in the middle and sag, a third of its books are gone and leave dark gaps, the others lean; the carved crest on top is broken with a piece missing; one cupboard door below hangs crooked from one hinge. The skulls on its top stay. "
        "THE SMALL POINTED WINDOW: several of its diamond panes are missing and show the black night, the lead is bent. "
        "THE STATUE still stands on its plinth, which has one deep crack. Its raised right palm is broken off at the wrist and lies on the floor directly in front of the plinth. Half of its branch crown is snapped off. "
        "Its iron staff has SNAPPED: the hand holds only a short upright stump that ends just above the fist and below it nothing; the upper part with the ring lies flat on the floor in the open space between the plinth and the alcove step. The wall where the staff stood is plain stone. "
        "THE ARMCHAIR stands where it is, faded and badly torn, with pale stuffing and one spring bursting from the seat and the back; there is no cushion and no blanket; its left arm, at the viewer's right, is broken off and lies on the rug in front of the chair. "
        "THE SMALL ROUND TABLE has fallen over: it lies on its side on the left part of the rug, exactly where it stood, its round top toward the viewer, one of its feet broken. It stays close to the chair. "
        "THE ROUND RUG keeps its place and its round shape but is faded gray-red, threadbare, with a torn, ragged edge and one long rip. The rug at the right of the chair is bare. "
        "THE TWO STACKS OF BLACK BOOKS at the front left with the skull stay exactly as they are, only their black candles are out. "
        "THE SCONCES on the two wooden pilasters hang crooked. THE DOOR stays, weathered, with one split board. "
        "THE ALCOVE: its stone is cracked and the lower right part of its tracery has broken out, leaving a jagged gap. The deep red color behind the case is gone: the niche is cold dark gray stone. "
        "The glass case is SMASHED: big jagged shards in a bent, tarnished brass frame, its peaked top broken open. Two of the chains have snapped and hang down from their wall rings. "
        "The two low iron gates hang OPEN, swung outward to the left and right, bent; the brass padlock lies open on the alcove step. "
        "The tome itself is whole, upright, red and easy to see. From it leaks its curse: a sickly pale green glow close to the book and a few thin curls of pale green mist inside the alcove and just above its step. It does not color the walls. "
        "Nothing floats in the air. The light is cold, dim and blue-gray. Melancholy, not frightening: no blood, bodies, monsters or faces. No people, no animals, no bottles or flasks, no text or symbols. "
        "Plain dark navy background outside the border.",
        "restored"),
    # Dropped by the maintainer for angel-2; its sketch is no longer in the code.
    "keeper-1": _tome(
        _TOME_ADD +
        "THE STATUE on the plinth becomes 'the raven keeper', a hooded keeper of pale gray carved stone, in the same place and just as large. Finish the flat gray and dark shapes: "
        "1. THE RAVEN is the most striking thing: one big, heavy raven of nearly BLACK polished stone, twice as large as the keeper's head, perched on the keeper's raised forearm at the right. It is seen from the side, facing LEFT toward the hood, with a strong pointed beak, shaggy throat, folded wing and long tail hanging behind the arm. "
        "Its whole silhouette stands dark and clear in front of the plain, evenly lit, light gray wall, with a thin light edge along its back, so that anyone recognizes a raven even in a tiny picture. Exactly where the dark shape is sketched. It does not touch the bookcase. "
        "2. THE FOREARM: the wide stone sleeve is lifted sideways to the right, its hand holding the raven's feet. The palm of the old statue is gone. "
        "3. THE CROWN: a tall, closed crown of upright broad stone feathers standing on the hood, side by side without gaps, exactly where it is sketched. No branches. "
        "4. THE STAFF: a straight, thick wooden staff from its head down to the plinth, held by the stone fist. Its head is a closed round disk of pale stone, carved with one crescent moon, solid, without any hole. "
        "5. The face stays an empty dark hood. The robe falls in the same long folds. "
        "The plinth and its two lit candles, the wall, the window, the pilaster and the bookcase stay exactly as they are; on the wall lies one soft shadow of the statue.",
        "plan-keeper"),
    # The maintainer found the keeper too like the warden: the bought statue is this angel instead.
    "angel-1": _tome(
        _TOME_ADD +
        "THE STATUE on the plinth becomes a WEEPING ANGEL of weathered gray stone, the common figure of old graveyards, standing where the flat gray shapes are sketched, exactly as tall and as wide. Finish the shapes: "
        "1. THE WINGS are the most striking thing: two big, tall feathered stone wings, folded close behind the shoulders. Their rounded tops rise higher than the head at its left and its right, and their long tips reach down to the plinth. "
        "Carved in clear layers: short scale-like feathers at the top, long straight ones below. They keep exactly the outline that is sketched, closed and solid, without gaps, and are a little lighter than the wall, so that the pair of wings reads even in a tiny picture. "
        "2. THE HEAD is bowed deeply, turned a little to the left like the plinth's front. Simple carved hair, parted and tied at the neck; no hood, no crown, no halo, no veil. "
        "3. BOTH HANDS are raised and pressed flat over the face, fingers side by side, so that the face is completely hidden: no eyes, no mouth. The two forearms rise from the elbows in front of the chest; plain sleeves have slipped to the elbows. "
        "4. THE ROBE is long and plain, with a simple cord at the waist, and falls in deep straight folds to the plinth, where its hem lies as sketched. "
        "All of it is carved from the same gray stone as the plinth, with a few fine cracks, one chipped feather, dark stains below the hands like old rain, and small patches of dull gray-green lichen on wings and shoulders. Sad and eerie, still. No staff, no weapon, no blood. "
        "The plinth and its two lit candles in front of the robe, the wall, the window, the pilaster and the bookcase stay exactly as they are. On the wall to the right lies one soft shadow of the wings.",
        "plan-angel"),
    # angel-1's wings left the warden's ring and crown uncovered, and its mouth showed. The wings were stretched in code.
    "angel-2": _tome(
        "Edit the image, a close-up of a game room. Redraw ONLY the stone angel on the plinth, cleanly, in the same place, size and outline; everything else, camera, framing, and the position, size, outline and color of every other object, stays exactly as it is. "
        "Same art style: confident near-black ink outlines of the same weight as the bookcase's, crisp two-tone shadows, muted, softly textured color. No text, letters or symbols. "
        "1. THE WINGS were stretched roughly. Draw them anew at exactly this size, with their outer outline and their high rounded tops where they are now: two very large feathered stone wings, folded close, that MEET behind the head. "
        "The whole space between the two wings, above and beside the head and the shoulders, is filled with carved feathers; no wall shows between wing and head or between the wings, only a small notch at the very top. Beside the robe the long feathers lie close against it. "
        "The left wing's long tip stands on the plinth behind the taller candle. "
        "2. THE HANDS are pressed close together, side by side, and cover the whole face from forehead to chin: no nose, mouth, chin or eye shows. "
        "3. THE HEAD is bowed further down. The hair is long, straight and loose, parted in the middle, and hangs down in heavy carved strands on both sides of the hands to the chest. No band, no curls, no knot. "
        "4. THE ROBE is one plain, loose burial gown without any belt, cord or sash, falling in long straight folds from the shoulders to the plinth; its wide sleeves hang from the raised forearms. "
        "All is carved from the same gray, weathered stone as the plinth and about as dark, with a few cracks, one chipped feather, dark rain stains below the hands and small patches of dull lichen. Sad, eerie and still. No hood, crown, halo, staff, weapon or blood. "
        "The two lit candles stand in front of the robe, unchanged. On the wall to the right of the wings lies one soft shadow of the wings.",
        "plan-angel-2"),
    # The maintainer wanted the angel in the room's own view, not looking at the viewer, with better wings: a new sketch, plan_angel.
    "angel-3": _tome(
        _TOME_ADD +
        "On the plinth a STONE ANGEL is sketched, a weathered grave statue. Draw it finished, exactly inside the sketched outline. "
        "ITS DIRECTION is the most important: the picture is an isometric view from above, and the statue stands square on its square plinth with its back to the wall behind it. It faces straight out from that wall, toward the LOWER LEFT of the picture, in the direction of the plinth's lower left side. "
        "So we see it in three-quarter view, from its left side and a little from above: chest, bowed head, hands and feet all point to the lower left; we see the side and the back of its hair, its left shoulder and its left arm nearest to us. It does NOT face the viewer. "
        "THE WINGS, two alike, grow from its shoulder blades and are folded behind it, along the wall: the NEAR wing at the right is the larger, the FAR wing at the left is partly hidden behind head and arm. "
        "Each has one clean, smooth, rounded top edge and a clean unbroken outline, and carved feathers in orderly, even rows: three rows of short rounded ones, then long straight quills that lie side by side down to a pointed tip. "
        "The two wings overlap behind the head, so that only carved feathers are seen there: no gap, no dark patch. "
        "THE HANDS: both are raised to the bowed face and lie over it, one over the other, all fingers closed tightly side by side. The hands and the falling hair hide the face completely; no gap or dark slit between fingers or hands, no eye, nose or mouth. "
        "THE HAIR is long, plain and loose and falls over the shoulder. THE ROBE is one plain, loose gown without belt, in long straight folds, its hem spread on the plinth as sketched. "
        "THE STONE is the same dull, dark gray as the plinth and no lighter, with soft two-tone shading, a few hairline cracks and faint stains; no moss on the outline. The edges of the feathers catch a little light, so that the wings read even in a tiny picture. "
        "Sad, eerie, still. No hood, crown, halo, staff, weapon or blood. "
        "The plinth and the two lit candles in front of the robe, the wall, the window, the pilaster and the bookcase stay exactly as they are. On the wall to the right lies one soft shadow of the wings.",
        "plan-angel-3"),
    # angel-3 had the right turn, place and outline, but the sketch's ruled feathers, thick arms and a tiny hand.
    "angel-4": _tome(
        "Edit the image, a close-up of a game room. Redraw ONLY the inside of the stone angel's wings, and its arms and hands. The angel's outer outline, its turn to the lower left, its place, size and gray stone color, its head, hair and robe, "
        "and everything else in the picture, camera, framing, plinth, candles, wall, window, pilaster and bookcase, stay exactly as they are. "
        "Same art style: confident, hand-drawn near-black ink lines, crisp two-tone shadows, muted, softly textured color. No text, letters or symbols. "
        "1. THE WINGS: now their feathers are stiff, ruled lines with little spikes. Draw them as a sculptor would carve them, both wings alike: below the smooth rounded rim three orderly, overlapping rows of rounded feathers, each feather a separate shape with a fine central shaft, a lighter edge and a small shadow under it, "
        "each row a little longer than the one above; below them five or six long, broad flight feathers, gently curved, lying side by side like closed fan blades, each with its own rounded end, the longest forming the wing's tip. No spikes, no line that ends in the middle of nothing, no flat cut across the tip. "
        "2. THE ARMS: slender, natural forearms of an adult woman, narrower at the wrists, rising from the wide sleeves. "
        "3. THE HANDS: two graceful, adult hands with long fingers, large enough to cover the face from forehead to chin, as big as the face. The near hand lies flat over the face with its fingers closed side by side; of the far hand only the fingers show behind it. "
        "The face is bowed into the palms and hidden completely: no eye, nose, mouth or chin, and no gap or dark slit between hands, fingers and hair. "
        "Sad, eerie and still.",
        "angel-3"),
    "glass-1": _tome(
        "Edit the image, a close-up of a game room. Change ONLY the glass inside the small pointed window; its stone frame, its sill, its stone tracery and its exact outline stay, and everything else in the picture stays exactly as it is, in the same position, size and color. "
        "Same art style: confident near-black ink outlines, crisp shadows, muted, softly textured color. "
        "The two tall panes and the small quatrefoil become STAINED GLASS with thick dark lead lines and big, simple, clear shapes that can be read even in a tiny picture: "
        "at the top, in the quatrefoil, a full golden moon. In the two tall panes together, one picture: a black raven with spread wings before a deep blood-red sky in the upper half; below it bare, thorny black branches against deep violet and midnight blue; a band of warm amber glass at the bottom. "
        "The colors are deep and glow softly from the night light behind them; the inner side of the window's stone catches a faint red and amber shine. No light falls on the wall outside the frame. "
        "No people, no text, letters or symbols.",
        "plan-glass"),
    "reader-1": _tome(
        _TOME_ADD +
        "THE READER was pasted into the armchair. Draw them as really SITTING in this chair: one adult with light brown skin, in a soft, roomy cream wool cloak with a draped dusty-blue collar and one wooden button, hood up, face lowered and shaded, no hair visible, absorbed in the open brown book held in both hands. "
        "Keep their size, their place and their pose. They sit deep in the seat, leaning back against the red leather; the cloak spreads over the seat's front edge with a soft shadow on the chair. The knees bend over the seat's front edge, the lower legs in dark trousers come down in front of the chair, "
        "and BOTH brown lace-up boots stand FLAT AND FIRMLY ON THE RUG, side by side, soles on the carpet, a little in front of the chair's front feet, each with a small dark contact shadow on the rug right under the sole. Finish the flat brown shapes as these boots. Realistic human proportions. "
        "The chair's carved frame, arms, blanket and feet stay exactly as they are and show around the reader. The table is empty. The rug and the floor stay exactly as they are.",
        "plan-reader"),
    "brazier-1": _tome(
        _TOME_ALONE +
        "The object, exactly one, in the middle, filling about 85 percent of the picture's height: an old standing IRON BRAZIER for a dark stone library. "
        "A wide, shallow, round bowl of black wrought iron with a riveted rim, on three slender, slightly curved iron legs joined by one ring near the floor, each ending in a small claw foot. The bowl is heaped with glowing coals, and a lively, warm orange and yellow FIRE burns in it, about as tall as the bowl is wide, with a few flame tips. "
        "The flames are solid painted shapes with clear edges; no smoke, no sparks, no glow on the background. The whole brazier is about as tall as the armchair in the image. "
        "The camera looks down from above at a high three-quarter angle, as in the image: the bowl's rim is a wide ellipse. "
        "The image shows ONLY the art style, line weight, muted color and camera angle: do not draw its furniture. Confident near-black ink outlines, thickest around the silhouette; crisp two-tone shadows. No text or symbols.",
        "style-tome"),
    "gramophone-1": _tome(
        "Finish the first image, a rough plan of a small wall shelf on a flat magenta background, as a real painted object. Keep the shelf's position, size and angle exactly: a thick dark walnut board, clean on top, on small black iron scroll brackets. "
        "On the shelf stands the GRAMOPHONE from the second image, WITHOUT its round table and table legs: only the square wooden box with the black record, the crank and the big brass horn. The box stands firmly on the middle of the board, turned like the board, with a small dark contact shadow on the board only. "
        "It is big for the shelf: the horn opens to the LEFT and toward the viewer and reaches up nearly to the top of the picture. "
        "The background stays completely flat, even, pure magenta (#FF00FF): no wall, no shadow on it; it shows cleanly through every gap, also between horn and box. "
        "The third image shows ONLY the art style, line weight and camera angle: do not draw its furniture. Confident near-black ink outlines, crisp two-tone shadows, muted, dusty color. No text, letters or symbols; the brass plate is blank.",
        "plan-gramophone", "ref-gramophone", "style-tome"),
    "candle-cup-1": _tome(
        _TOME_ALONE +
        "Exactly TWO small objects, side by side with a wide magenta gap between them, on the same height: "
        "LEFT, a CANDLE: one thick, half burnt cream candle with a clear, bright orange-yellow flame and a little wax, all of it on the candle and in the dish, in a low, aged brass chamberstick with a round dish and one ring handle. "
        "RIGHT, a CUP: one wide, dark red glazed tea cup on a small saucer, full of golden herbal tea, one short sprig of lavender lying on the saucer, two small, solid, pale curls of steam rising from it. "
        "The candle is twice as tall as the cup. Both are drawn big, simple and sturdy, with few details, so that they can be read when very small. "
        "The camera looks down from above at a high three-quarter angle, as at the round table in the image: dish, saucer and cup rim are wide ellipses. "
        "The image shows ONLY the art style, line weight, muted color and camera angle: do not draw its furniture. Confident, thick near-black ink outlines around each object; crisp two-tone shadows; no glow on the background. No text or symbols.",
        "style-tome"),
    "card-declutter-1": _tome(
        "Draw one tall poster card in exactly the style of the first image: a flat, bold, screen-printed poster in charcoal black, dark grey, mid grey and pale grey with ONE accent color, deep blood red; strong shapes, thick black shadows, worn print texture, the same thin border and the same framing. "
        "At the top, in large worn slab capitals like the first image's, pale grey fading into red at the foot, exactly these words: THE SHADOW QUARTER. "
        "At the bottom, in the same capitals, plain pale grey, on two lines, exactly these words: CLEAR THE TOME'S CHAMBER. "
        "No other text, letters, runes or numbers anywhere. "
        "Between them a new picture: a dark stone chamber with a pointed gothic arch, thick with cobwebs. In front a big old broom sweeps a heap of rubble, fallen books, a human skull and loose blank pages aside; behind the broom the swept floor is clean and pale. The dust that it whirls up rises as one curling RED cloud, like the red smoke of the first image. Behind, small, under the arch, a closed red book in a glass case. "
        "The second image shows what the chamber looks like; take only its arch, case and skulls, not its style. No people, no hands. Eerie, never gory.",
        "card-seal-cursed-vault", "restored", shape="2:3", size="1K"),
    "card-repair-1": _tome(
        "Draw one tall poster card in exactly the style of the first image: a flat, bold, screen-printed poster in charcoal black, dark grey, mid grey and pale grey with ONE accent color, deep blood red; strong shapes, thick black shadows, worn print texture, the same thin border and the same framing. "
        "At the top, in large worn slab capitals like the first image's, pale grey fading into red at the foot, exactly these words: THE SHADOW QUARTER. "
        "At the bottom, in the same capitals, plain pale grey, on two lines, exactly these words: MEND THE CHAMBER'S FURNITURE. "
        "No other text, letters, runes or numbers anywhere. "
        "Between them a new picture: in a dark stone chamber stands a big, torn, tufted wingback armchair in red, seen from the front, stuffing bursting from its seat. A huge curved upholstery needle with a long RED thread is sewing the tear shut by itself, the thread curling through the air across the picture. On the floor before the chair lie a hammer, a few nails and the broken stone hand of a statue. Behind the chair, in grey, the hooded stone statue with its snapped staff and a cabinet with shattered glass. "
        "The second image shows what the chamber and its furniture look like, not the style. No people. Eerie, never gory.",
        "card-seal-cursed-vault", "restored", shape="2:3", size="1K"),
    "chair-ruined-1": _tome(
        "Edit the image, a close-up of a ruined game room. Change ONLY the torn red armchair in the middle; the round rug, the fallen table, the broken red arm piece on the rug and the floor stay exactly as they are, in the same position, size and color. "
        "Same art style: confident near-black ink outlines of the same weight, crisp two-tone shadows, muted, softly textured color. "
        "THE CHAIR'S ARM AT THE VIEWER'S RIGHT IS MISSING: it has broken off and is the piece that lies on the rug. Where it was there is nothing but open air, and one sees the rug behind it. "
        "Left of it are only a short, splintered stump of pale raw wood at the side of the seat and a ragged tear with stuffing at the edge of the backrest. The side of the seat cushion is now visible. The front leg below stays. "
        "The arm at the viewer's left, the backrest, the wooden frame, the spring and the seat stay exactly as they are. Nothing floats. No text or symbols.",
        "plan-chair-ruined"),
    # Over the finished ruin. What it adds is cut out afterwards, so nothing else may move.
    "cluttered-1": _tome(
        "Edit the image, a ruined game room in which heaps of rubble, books, pages and cobwebs were sketched roughly as flat shapes and thin lines. Finish ONLY these sketched things so that they look originally drawn; do not move them and add nothing elsewhere. "
        "The camera, framing, border, walls, holes and cracks, floor, furniture, statue, alcove, mist, rug, chair, table and every other thing stay exactly as they are, same position, size, outline and color. Same art style, ink outlines and line weight. "
        "1. FLAT GRAY SHAPES on the floor: heaps of broken gray stone blocks and smaller chunks, fallen from the walls, with dust and small chips close around them. "
        "2. FLAT BROWN, RED, GREEN AND BLUE SHAPES on the floor: fallen, closed old books with cream page edges, lying flat or leaning on each other in an untidy heap. "
        "3. FLAT CREAM SHAPES on the floor: loose, blank, yellowed pages with curled corners, lying flat on the tiles. "
        "4. THIN WHITE LINES: big, thick, dusty cobwebs, clearly visible pale gray-white webs with torn holes and hanging threads, fastened at their ends to the wall, wood or stone exactly where they are sketched. "
        "The floor between the sketched heaps stays empty and clean. Each heap has a dark contact shadow. Nothing floats. No flames, no people, no animals, no spiders. No text, letters or symbols; the pages are blank. Plain dark navy background outside the border.",
        "plan-clutter"),
    # The first one kept the sketch's ruled webs and drew the stones like cut gems.
    "cluttered-2": _tome(
        "Edit the image, a ruined, cluttered game room. The camera, framing, border, walls, holes and cracks, floor, furniture, statue, alcove, mist, rug, chair, table, books and every other thing stay exactly as they are, same position, size, outline and color. Same art style, ink outlines and line weight. "
        "Redraw ONLY these three kinds of things, each in the place where it is now: "
        "1. EVERY COBWEB: now they are stiff, ruled grids with straight outer edges. Make each a natural, old, dusty spider's web: many fine threads fanning out from its corner to uneven points on the stone or wood, joined by rows of small arcs that SAG in curves; torn holes, a few loose threads hanging straight down, thicker and paler gray-white dust where the threads meet in the corner. "
        "No straight vertical or horizontal border line, no square shape. The webs in the room's upper corners are big and thick and can be seen at once. "
        "2. EVERY HEAP OF STONES: now they are separate, neat, six-sided gems. Make each a jumbled HEAP of broken wall stone: rough, irregular, sharp-edged lumps and squared corner pieces of gray blocks, of very different sizes, touching and lying on each other, with crumbs, mortar dust and small splinters around. The heaps are as wide as the group of stones is now, and a little higher. "
        "3. EVERY LOOSE PAGE: completely BLANK, plain yellowed paper without any lines or marks, some torn at the edge, some curled, lying at different angles. "
        "Add nothing elsewhere; the floor between the heaps stays empty. Nothing floats. No flames, no people, no animals, no spiders. No text, letters or symbols. Plain dark navy background outside the border.",
        "cluttered-1"),
    # Sketched webs stay ruled, so the webs come from words alone, on the bare ruin. cluttered-2 gives the rest.
    "webs-1": _tome(
        "Edit the image, a ruined game room. Add ONLY old COBWEBS. The camera, framing, border, walls, floor, furniture, statue, alcove, mist, rug, chair, table and every other thing stay exactly as they are, same position, size, outline and color. Same art style. "
        "The cobwebs are natural spider's webs drawn in thin, pale gray-white lines: threads fanning out from a corner, joined by many small arcs that sag in curves, torn holes, loose threads hanging down. They are dusty, large and clearly visible against the stone. No solid outlines, no square shapes. "
        "Put them ONLY here: "
        "1. at the far left end of the left wall, in the corner under the carved cornice, a big one; "
        "2. at the far right end of the right wall, in the corner under the carved cornice, a big one; "
        "3. on both sides of the back wall, in the corners where each dark wooden pilaster meets the cornice, a big one each, and a smaller one right of the right pilaster, above the pointed window; "
        "4. inside the alcove's pointed arch, in its left and right upper sides, one each; "
        "5. between the skulls on top of the glass cabinet and between the skulls on top of the bookcase, thin webs draped over them; "
        "6. low down, between the door frame and the glass cabinet's foot, between the statue's robe and the bookcase, and at the bookcase's right foot, a small one each. "
        "Nowhere else: nothing on the floor, the chair, the table, the rug, the window or the tome's case. No rubble, no pages, no books added. No spiders, no flames, no people, no animals, no text. Plain dark navy background outside the border.",
        "ruined"),
    # The Soaking in Nature. ivy_cursed_tome.py sketches it on the finished room with magenta walls, and cuts it out again.
    "ivy-1": _tome(
        "Edit the first image, the upper part of a game room. Its walls are flat, pure magenta (#FF00FF), and rough flat green shapes are sketched along the top of the walls. Finish ONLY the green shapes: make them real, originally drawn IVY that trails along the top of the walls just under the carved wooden frieze. "
        "The ivy stays exactly where it is sketched: the same band, the same thickness, and each hanging strand in the same place and of the same length. No ivy anywhere else: nothing on the gray panel, the dark squares, the gramophone, the window, the pointed arch, the candles or the skulls, and nothing lower on the walls. "
        "It is OLD, WILD, half-neglected English ivy in a gloomy stone chamber: thin, twisting brown woody stems run along the wall's upper edge; lobed ivy leaves of different sizes overlap in loose, uneven clumps with small gaps; a few leaves are withered and brown. The strands hang straight down, thin, with single leaves left and right that get smaller toward the curled tip. "
        "Simple, bold leaves: each leaf is about as large as one sketched green shape, with a clear lobed outline and one pale middle vein, not hundreds of tiny ones. "
        "Color: dark, dull, slightly grayish green, lighter on the upper side of the front leaves, deep blackish green behind, so that it reads against gray stone as well as against dark red stone. No flowers, no berries. "
        "The magenta walls stay completely flat, even and pure: no shadow, no stones, no shading on them; the magenta shows cleanly through every gap between the leaves and does not tint them. "
        "Everything else, the camera, framing, dark frame, carved frieze, pillars, arch, window and furniture, stays exactly as it is, same position, size and color. "
        "The second image shows how our game draws ivy: take only its leaf shapes, line weight and shading. Confident near-black ink outlines, crisp two-tone shadows, muted, softly textured color. No animals, no text, letters or symbols.",
        "plan-ivy", "style-ivy", shape="21:9"),
}


# The Hall of Whispers, room 1 of the Shadow Quarter. Task A1: the concept of round 3 with the keeper's keys further from mirror 4.
# cut_hall_of_whispers.py makes the close-up, lays the arm back and takes the portraits off the walls.
_HALL = ".superpowers/heart-of-the-library/source/hall-of-whispers/"

heart_hall_of_whispers = {
    "keeper-1": {
        "prompt": "Edit this close-up of a finished game room picture. Keep the camera, framing, art style, light, both golden mirror frames, their glass, the stone wall, the plinth and the statue's face, hair, cloak, gown, "
        "outline and other hand exactly as they are, in the same place and size. Change ONLY the statue's lowered arm, at the left, with its ring of keys: "
        "the arm now hangs down close to her body, almost straight, its wide sleeve lying against the skirt, and the hand holds the ring of three keys in FRONT of her skirt, so that the hand, the ring and all three keys lie entirely over the pale gown. "
        "The ring and the keys keep their size and drawing and stay easy to see: dark ink outlines on the pale stone. "
        "Where the hand and the keys were, between the golden frame and her cloak, there is now only the bare stone wall, its blocks and joints running through unbroken: a wide, clear strip of empty wall between the mirror's frame and the statue. "
        "All of the statue, with sleeve, hand and keys, is the same pale gray carved stone. No text, letters or symbols, nothing added.",
        "reference_image": [_HALL + "keeper-plan.png"], "model": "gemini-nano-banana-3", "image_size": "2K", "aspect_ratio": "1:1",
    },
}


# Task A2: the hall broken but swept, the clutter over it, the four styles to buy, the reader and three quest cards. Task A5: roses on trellises.
# trellis-left-1 was drawn after a sketch with roses a third smaller: specks on the page. trellis-left-2 is not used either: the maintainer chose the style of trellis-right-1 for both doors. roses-1, dried bunches at the statues' feet, is no longer used.
# ruin_hall_of_whispers.py makes the plan-* and style-hall pictures and cuts what comes back. All from words and this project's own art.
_hall = lambda prompt, *refs, shape="16:9", size="2K": {
    "prompt": prompt, "reference_image": [(r if "/" in r else _HALL + r) + ".png" for r in refs],
    "model": "gemini-nano-banana-3", "aspect_ratio": shape, "image_size": size}
_HALL_STYLE = "Same art style: confident near-black ink outlines of the same weight, crisp two-tone shadows, muted, softly textured color. No text, letters or symbols. "
_ON_MAGENTA = (
    "The background stays completely flat, even, pure magenta (#FF00FF), with no floor, wall, shadow or glow on it; it shows cleanly through every opening and does not tint anything. "
)
_BENCH_KEEP = (
    "Edit the image: a wooden church bench alone on flat magenta. Replace it by ANOTHER BENCH of the same size, seen from exactly the same camera, in exactly the same place. "
    "Its footprint is unchanged: the outer edges of its two ends, its top edge, the front edge and height of its seat and the points where its feet touch the ground lie exactly where they are now; its silhouette is never smaller than the old one's. "
    "The seat stays one straight, level bench seat for two people, seen from the front and a little from above, with its armrests in the same places. "
)
_MIRROR_KEEP = (
    "Edit the image: the tall pointed gothic frame of a wall mirror, without its glass, alone on flat magenta. Replace it by ANOTHER FRAME in exactly the same place and size, seen straight from the front. "
    "Its outer silhouette covers the old one completely: same pointed arch, same width, same height, same straight sides and foot, a little wider rather than narrower everywhere. "
    "Its one large opening stays where it is: the two uprights are as wide as now, the bottom rail as high as now, and all of the opening is pure magenta. Exactly symmetrical, left and right. "
)
_TRELLIS = (
    "The first image is a rough sketch on flat magenta: two tall panels of lattice and a thin hoop, with blots for leaves and roses. Turn it into the finished drawing: OLD CLIMBING ROSES ON A GOTHIC WROUGHT-IRON TRELLIS that will be laid around a church door. "
    "The two panels, their slanting perspective, their size and their places stay EXACTLY as sketched, and so does the hoop that joins them; the middle, below the hoop and between the panels, stays completely empty: pure magenta, no door, no arch of stone. "
    "THE TRELLIS is black iron with thin cold light edges: a few thick upright bars and slanting cross bars, each panel closed at its top by small pointed gothic arches between the bars, no higher than the sketch. It lies flat against a wall that runs away from us, so nothing in it is seen from the front. "
    "THE ROSES grow from a low clump of leaves at the foot of each panel: strong, dark, thorny stems wind up through the bars and meet along the hoop; dark, dull green leaves in bold clusters; and deep BLOOD-RED roses in full bloom, FEW AND VERY LARGE: one for each red blot, every bloom as big as its blot, wider than a whole square of the lattice, with a few broad, simple petals, so that they read as roses when the picture is tiny. No small roses, a few buds. "
    "Leaves and roses keep close to the bars and never hang far beyond the sketched outline, above all not above the panels and not into the empty middle. Between the bars and leaves the magenta shows cleanly. No grass, no earth, no pots, no petals on the ground, no ribbons. "
    + _ON_MAGENTA + "The second image shows the {side} door of the hall where it will hang: take ONLY its camera angle, its light, its ink and its muted colors, and draw nothing of it. "
)
_CARD = (
    "Draw one tall poster card in exactly the style of the first image: a flat, bold, screen-printed poster in charcoal black, dark grey, mid grey and pale grey with ONE accent color, deep blood red; strong shapes, thick black shadows, worn print texture, the same thin border and the same framing. "
    "At the top, in large worn slab capitals like the first image's, pale grey fading into red at the foot, exactly these words: THE SHADOW QUARTER. "
    "At the bottom, in the same capitals, plain pale grey, on two lines, exactly these words: {name}. "
    "No other text, letters, runes or numbers anywhere. Between them a new picture: {picture} "
    "The second image shows what the hall looks like; take only its things, not its style. No living people. Eerie, never gory."
)
_card_of = lambda name, picture: _hall(_CARD.format(name=name, picture=picture), _TOME + "card-seal-cursed-vault", "restored", shape="2:3", size="1K")

heart_hall_of_whispers |= {
    "ruined-1": _hall(
        "Edit this picture. It is the 'after' frame of a before-and-after game; draw the 'before': the same hall BROKEN, but SWEPT. Camera, framing, room shape, border, cornice, stone blocks, floor joints, both doors, and the position, size and outline of everything "
        "that still stands must match this picture EXACTLY, with the same art style, ink outlines and line weight. Nothing is moved, added or left out except as described. The damage is large, so that every broken thing is plain even when the picture is very small. "
        "SWEPT means: there are NO cobwebs, NO rubble, NO stones, NO loose boards, NO crumbs and NO dust heaps anywhere. The open floor is bare. "
        "THE FIVE MIRRORS are shattered: in each, large jagged pieces of silvered glass still sit in the frame, crossed by star-shaped cracks, and between them big pieces are missing, where the dark wooden backing shows. Each frame stays whole, straight and in its place, tarnished a little darker. "
        "Sharp, shining gray-blue shards lie on the floor ONLY in a narrow strip directly at the foot of the long wall, right below each mirror and no wider than that mirror; none further forward, none beside the doors. "
        "THE FOUR STATUES stand on their plinths. The lady at the right has lost the arm that held the keys: it is broken off just below the shoulder, leaving a short rough stump under her cloak, and the skirt behind it is whole; the arm with its ring of keys lies on the floor right in front of her plinth, close to it. "
        "The other three keep all their limbs and have a few cracks; the veiled woman's veil is whole and smooth. "
        "THE ALTAR has one upper corner broken off and a deep crack; its flat top is empty. The two candles on its step and the four in the wall sconces stay exactly where they are and just as tall, but they are OUT, with a black wick: no flame, no glow and no warm light anywhere, on the wall, the altar, the step or the floor. "
        "THE LEFT BENCH is broken: its carved back is splintered with a big jagged gap in the right half, and its RIGHT end has given way, so that the right third of the seat has snapped off and slopes down to the floor, the velvet torn there with gray stuffing coming out. "
        "But the LEFT half of its seat is sound and level: left end, left armrest, left feet and the left half of the red seat stay exactly as they are, faded and worn, so that one could still sit there. "
        "THE RIGHT BENCH has fallen forward onto its face in its own place, so that its plain wooden back is uppermost and its short legs point backward and up. Both benches stay within the space they take now: nothing of them lies further left or right on the flagstones. "
        "THE LONG RED RUNNER keeps its place; it is faded, frayed and torn with holes, and its ragged ends lie inside its present outline, never beyond it. "
        "THE DOORS: each oak door has a split board; its outline is the same. "
        "THE WALLS: on the long wall one block has fallen out high up, left of the middle mirror's top, and leaves a dark hole; a few long cracks beside it. One crack low on each end wall, between the door and the corner. The upper parts of both end walls, above the doors, are plain, whole stone and completely bare. "
        "THE FLOOR: a few flagstones cracked across, in the open middle between the altar and the benches; no holes. "
        "The light is cold, dim, even gray-blue, still bright enough to see everything. Melancholy, hushed and eerie, not frightening. No pictures, frames or nails on the end walls, no blood, no skulls, no ghosts, no people, no animals, no windows, no text or symbols. Outside the border the same plain dark navy.",
        "restored"),
    "bench-stone-1": _hall(
        _BENCH_KEEP +
        "THE NEW BENCH is carved from PALE, warm gray STONE like an old cathedral's: massive end pieces with simple rounded shoulders, a solid high back with a row of four broad, shallow pointed arches in relief, a thick stone seat on a solid stone front that reaches down between the feet, "
        "with a few chips and hairline cracks. On the seat lies one long, flat, dark CHARCOAL-PURPLE velvet cushion with a plain piped edge, as thick as the red one now, over the whole length. Bold, simple shapes that read when tiny: pale stone, dark cushion. "
        "It is clearly stone, not wood, and lighter than the floor of the hall in the second image. " + _ON_MAGENTA + "The second image shows ONLY the art style and light. " + _HALL_STYLE,
        "plan-bench", "style-hall"),
    "bench-iron-1": _hall(
        _BENCH_KEEP +
        "THE NEW BENCH is WROUGHT IRON, black with thin, cold light edges: the high back is an open row of six tall, slender POINTED ARCHES of thick iron bars between a strong top rail and the seat, the openings between the bars showing pure magenta; the ends are iron scrolls that form the armrests; slim iron legs, "
        "one in the middle. On the iron seat lies one long, flat cushion of deep BOTTLE GREEN velvet, as thick as the red one now, over the whole length. The bars are thick and few, so that the row of arches reads when the picture is tiny. "
        + _ON_MAGENTA + "The second image shows ONLY the art style and light. " + _HALL_STYLE,
        "plan-bench", "style-hall"),
    "mirror-thorns-1": _hall(
        _MIRROR_KEEP +
        "THE NEW FRAME is BLACK WROUGHT IRON grown over with THORNS AND ROSES: the uprights and the arch are thick twisted black briar stems with big curved thorns, closely wound, with thin cold light edges; dark iron leaves; and dull, dark-red iron ROSES in full bloom, large and simple: "
        "one big one at the arch's point, one on each side where the arch begins, and one at each lower corner. The head of the arch, above the two uprights, is filled with a lattice of crossing briar stems with a rose in its middle, where the old tracery was, with openings between the stems. "
        "Few, bold shapes that read when the picture is tiny. " + _ON_MAGENTA + "The second image shows ONLY the art style and light. " + _HALL_STYLE,
        "plan-mirror", "style-hall", shape="9:16"),
    "mirror-moons-1": _hall(
        _MIRROR_KEEP +
        "THE NEW FRAME is old, slightly tarnished SILVER, pale and cool, with MOONS AND STARS: smooth, slender rounded uprights and a smooth pointed arch with a dark engraved groove; a big silver CRESCENT MOON standing in the head of the arch where the round tracery was, held by a few curved silver bars, with small openings around it; "
        "a row of bold little five-pointed stars climbing both sides of the arch on its outer edge, a larger star on its point, one full round moon on each side where the arch begins, and a star at each lower corner. Few, bold shapes that read when the picture is tiny. "
        + _ON_MAGENTA + "The second image shows ONLY the art style and light. " + _HALL_STYLE,
        "plan-mirror", "style-hall", shape="9:16"),
    "roses-1": _hall(
        "Draw what is described below alone on a completely flat, even, pure magenta (#FF00FF) background. No floor, no shadow on the background, no frame. The magenta shows cleanly through every gap and tints nothing. "
        "THREE separate little offerings of DRIED WHITE ROSES, side by side with wide magenta gaps between them, each of them low and wide, as if laid down on a stone floor before a statue, all seen from a high three-quarter angle from above: "
        "LEFT, a bunch of five dried white roses lying on its side, stems to the left, blooms to the right, tied with a faded dark-red ribbon. MIDDLE, the same kind of bunch, but with three roses, lying the other way, blooms to the left, and two loose petals close to it. "
        "RIGHT, two single crossed roses with three fallen petals. "
        "The roses are large, simple, half-open old blooms of yellowish ivory white, with darker, brownish edges; dry, dull gray-green leaves and thin brown stems. Drawn big and sturdy with few details, so that the pale blooms read as roses when very small. "
        "The image shows ONLY the art style, line weight, light and camera angle: draw none of its things. " + _HALL_STYLE,
        "style-hall"),
    "trellis-left-2": _hall(_TRELLIS.format(side="left") + "The roses climb thickest at the foot of the wide panel at the right of the arch, and thin out upwards. " + _HALL_STYLE, "plan-roses-left", "style-door-left", shape="3:4"),
    "trellis-right-1": _hall(_TRELLIS.format(side="right") + "The roses climb thickest up the outer panel, at the right, with one long shoot along the arch. " + _HALL_STYLE, "plan-roses-right", "style-door-right", shape="3:4"),
    "reader-1": _hall(
        "Edit the image, a close-up of a game room in which a reader was pasted roughly onto a bench. Finish only the reader so that they look originally drawn there; everything else, camera, framing, bench, runner, floor, stays exactly as it is, in the same position, size, outline and color. "
        "THE READER really SITS on the bench: one adult with light brown skin, in a soft, roomy cream wool cloak with a draped dusty-blue collar and one wooden button, hood up, face lowered and shaded, no hair visible, absorbed in the open brown book held in both hands. "
        "Keep their size, place and pose. The bench's seat is seen from the front: they sit on the red cushion, leaning back lightly, the cloak spreading a little over the cushion's front edge with a soft shadow on the velvet; the knees bend over the front edge, "
        "the lower legs in dark trousers come down in front of the bench, and BOTH brown lace-up boots stand FLAT AND FIRMLY on the red runner, side by side, a little in front of the bench, each with a small dark contact shadow right under the sole. Realistic human proportions. "
        "They keep to the left half of the bench; the right half of the seat stays empty. " + _HALL_STYLE,
        "plan-reader", shape="1:1"),
    "card-declutter-1": _card_of("SWEEP THE WHISPERING HALL",
        "a long dark stone hall seen down its length, tall pointed mirrors on both sides, thick with cobwebs that hang from wall to wall. In front, large, an old broom sweeps a heap of broken stones and gray dust aside; behind it the swept flagstones shine pale, with a line of RED footprints of dust leading away down the hall. "
        "The whirled-up dust curls as one thin RED cloud between the mirrors, faintly shaped like a whispering mouth's breath. No books."),
    "card-repair-1": _card_of("MEND THE HALL'S FURNISHINGS",
        "in a dark stone hall stands the stone statue of a solemn medieval lady in cloak and gown, seen from the front down to her plinth; one of her arms has broken off at the elbow. The broken stone arm, still holding a big iron ring with three old keys, floats just below its stump, and between them glowing RED cracks and threads draw the two together. "
        "Before the plinth a splintered church bench with torn RED velvet, a hammer and a few nails; a torn RED runner lies on the floor."),
    "card-fuse-1": _card_of("FUSE THE SHATTERED GLASS",
        "one tall, pointed gothic mirror, seen from the front, fills the picture. Its glass is broken into many big jagged shards that fly back into the frame; the cracks between those already in place glow RED like molten metal. In the glass, only as a dark shape, stands something tall and faceless with a finger at its lips. "
        "At both sides a wall sconce with a burning candle with a RED flame; loose shards lie on the flagstones in front."),
    # ruined-1 broke off the wrong arm, so the whole keeper was laid back and only this arm is broken again.
    "keeper-ruined-1": _hall(
        "Edit this close-up of a ruined game room. Keep the camera, framing, art style, light, both mirror frames with their broken glass, the stone wall, the plinth and the statue's face, hair, cloak and outline exactly as they are, in the same place and size. "
        "Change ONLY the statue, the stone lady: "
        "1. THE LOWERED ARM at the left, with its hand, its ring and its three keys, is GONE. It has broken off just below the shoulder: under the cloak's edge only a short, rough, pale stump with a jagged, clearly visible broken face sticks out, about as long as her head is wide. Below the stump there is no sleeve, no hand, no ring and no key: "
        "one sees her plain skirt with its long folds and, beside it, the dark inner side of the cloak. "
        "2. Her OTHER arm, with its wide sleeve and its hand laid on her waist, stays exactly as it is. "
        "3. Two or three dark cracks run through her gown and the plinth. "
        "All of her is the same gray carved stone. " + _HALL_STYLE,
        "plan-keeper-ruined", shape="1:1"),
    "cluttered-1": _hall(
        "Edit the image, a ruined game room in which heaps of stone were sketched roughly as flat gray shapes on the floor. Finish these sketched heaps, and hang cobwebs where they are named below. Nothing else changes: the camera, framing, border, walls, hole and cracks, floor, doors, mirrors, shards, statues, altar, benches, runner and the broken arm "
        "stay exactly as they are, same position, size, outline and color. Same art style, ink outlines and line weight. "
        "1. EVERY GROUP OF FLAT GRAY SHAPES on the floor becomes a jumbled HEAP of broken wall stone, as wide as the group is now and a little higher: rough, irregular, sharp-edged lumps and squared corner pieces of gray blocks of very different sizes, touching and lying on each other, with crumbs and pale mortar dust close around, and a dark contact shadow. "
        "Not separate, not neat, not like cut gems. No heap anywhere else; the floor between the heaps stays empty and clean. "
        "2. COBWEBS, big, old, thick and dusty, pale gray-white, clearly visible: natural spider's webs of many fine threads that fan out from a corner, joined by rows of small arcs that SAG in curves, with torn holes and loose threads hanging down; no ruled grids, no square outlines. They hang ONLY here: "
        "a) in the two upper corners of the long wall, under the cornice, a big one each, spreading along the cornice and down the long wall beside the outermost mirrors, but not over a mirror's frame; "
        "b) under the cornice of the long wall, a few long dusty threads sagging from place to place between the tops of the mirrors; "
        "c) at the outermost upper corner of each end wall, right under the cornice, a small one; "
        "d) low down in the two corners where the long wall meets the end walls, near the floor, a middle-sized one each; "
        "e) between the veiled statue and the altar, and between the altar and the knight, one each; "
        "f) at the outer side of each door's arch, a small one. "
        "NO web over any mirror's glass or frame, none on the bare middle parts of the end walls above the doors, none on the benches or the open floor. "
        "No spiders, no flames, no people, no animals, no text, letters or symbols. Outside the border the same plain dark navy.",
        "plan-clutter"),
}
