/**
 * What `roomDecor.inUse` holds when nothing was chosen. Every group for sale is in it, so it is made from
 * the config: a test that writes the groups out breaks with the next room.
 */

import { DECOR_GROUPS, ORIGINAL } from '../../assets/js/config/decorConfig.js';

export const PLAIN_LOOK = Object.freeze(Object.fromEntries(DECOR_GROUPS.map(({ id }) => [id, ORIGINAL])));
