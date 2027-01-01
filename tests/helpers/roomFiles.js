/**
 * The data files of the rooms, as they lie in assets/data: a test that loops over them takes in the next
 * room by itself. builtRooms() in rooms.js is what the page has; builtRooms.test.js checks that both are
 * the same rooms.
 */
import fs from 'fs';
import path from 'path';

const DATA = path.join(__dirname, '../../assets/data');

/** ['cursedTomeRoom.json', ...] */
export const ROOM_FILES = fs.readdirSync(DATA).filter((name) => name.endsWith('Room.json'));

export const readRoom = (name) => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
