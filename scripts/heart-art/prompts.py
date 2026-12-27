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
