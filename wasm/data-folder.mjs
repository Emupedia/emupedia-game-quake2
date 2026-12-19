// Where the game files are, for the tools and tests that read them: the folder beside this repository that is named as the address the page loads them from (DATA_ROOT in web/data.js) with `.git`
// after it, unless --data=<folder> names another.  The address is written in web/data.js and nowhere else.

import path from 'node:path';
import { DATA_ROOT } from './web/data.js';

/** The folder of the game files beside this repository (`root` is the folder of this one). */
export const defaultDataFolder = (root) => path.join(root, '..', `${DATA_ROOT.replaceAll('/', '')}.git`);
