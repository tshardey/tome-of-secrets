/**
 * The exported pictures of every built room, by the room's key and without .webp: what is uploaded to
 * the room's folder (`imageBase`). Written out by hand, because builtRooms.test.js compares them with
 * what the room's data asks for: a wrong name there must not agree with itself. A new room is one more
 * list, a new picture one more name.
 */
export const ROOM_PICTURES = {
    heart: [
        'dark-rundown', 'dark-floor', 'dark-walls', 'dark-doors', 'dark-catalog', 'dark-bookcase', 'dark-hearth', 'dark-hearthclean',
        'dark-nook', 'dark-nookclean', 'dark-desk', 'dark-deskclean', 'dark-unlit', 'dark-chandelier', 'dark-full',
        'light-rundown', 'light-floor', 'light-walls', 'light-doors', 'light-catalog', 'light-bookcase', 'light-hearth', 'light-hearthclean',
        'light-nook', 'light-nookclean', 'light-desk', 'light-deskclean', 'light-unlit', 'light-chandelier', 'light-full',
        'paper-walls', 'paper-doors', 'paper-catalog', 'paper-bookcase', 'paper-chandelier', 'paper-hearth', 'paper-nook',
        'paper-doors-ruined', 'paper-catalog-ruined', 'paper-bookcase-ruined', 'paper-chandelier-ruined', 'paper-hearth-ruined', 'paper-nook-ruined',
        'tint-rug', 'leather-booth',
        'reader', 'reader-shadow', 'reader-toe', 'skin-deep', 'skin-umber', 'skin-brown', 'skin-tan', 'skin-honey', 'skin-fair',
        'cat', 'cat-shadow', 'cat-awake', 'cat-awake-shadow', 'gnome', 'gnome-shadow', 'moth', 'moth-shadow',
        'fire', 'candle', 'candle-shadow', 'tea', 'tea-shadow', 'excavation', 'excavation-shadow',
        'nature', 'nature-shadow', 'clouds', 'clouds-shadow'
    ],
    4: [
        'dark-ruined', 'dark-shell', 'dark-window', 'dark-cabinet', 'dark-bookcase', 'dark-statue', 'dark-chair', 'dark-vault',
        'dark-full', 'dark-window-stained', 'dark-statue-angel', 'dark-clutter', 'dark-glow', 'dark-glow-furniture',
        'stone-walls', 'stone-shell', 'stone-shell-ruined', 'stone-cabinet', 'stone-cabinet-ruined', 'stone-statue', 'stone-statue-ruined',
        'reader', 'reader-shadow', 'skin-deep', 'skin-umber', 'skin-brown', 'skin-tan', 'skin-honey', 'skin-fair',
        'brazier', 'brazier-shadow', 'gramophone', 'gramophone-shadow', 'candle', 'candle-shadow', 'tea', 'tea-shadow',
        'nature', 'nature-shadow'
    ],
    1: [
        'dark-ruined', 'dark-shell', 'dark-doors', 'dark-statues', 'dark-benches', 'dark-mirrors',
        'dark-mirrors-thorns', 'dark-mirrors-thorns-wall', 'dark-mirrors-moons', 'dark-mirrors-moons-wall',
        'dark-benches-stone', 'dark-benches-iron', 'dark-clutter', 'dark-glow', 'dark-glow-altar',
        'stone-walls', 'stone-shell', 'stone-shell-ruined',
        'stone-mirrors-thorns-wall', 'stone-mirrors-thorns-wall-ruined', 'stone-mirrors-moons-wall', 'stone-mirrors-moons-wall-ruined',
        'reader', 'reader-shadow', 'skin-deep', 'skin-umber', 'skin-brown', 'skin-tan', 'skin-honey', 'skin-fair',
        'brazier', 'brazier-shadow', 'candle', 'candle-shadow', 'tea', 'tea-shadow', 'nature', 'nature-shadow'
    ]
};
