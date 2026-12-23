import { getRequestHeaders } from '../../../../../script.js';
import { existingImageFolders } from './image-folders.js';
import { folderExists } from './image-folders-core.js';
import { cleanFolder, isSong } from './activity-rhythm-core.js';

/**
 * The music folder of the activities (fork): songs of the player's own, in user/images/FOLDER/ (the one place where SillyTavern both
 * lists and stores sound files, so a phone can add and play them too). There is no music with WorldKit, and none is needed.
 */
const songUrl = (folder, file) => `/user/images/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;

/** The songs in the folder as [{ file, url }], by name; none when the folder is not there (it is not made by looking). */
export async function listSongs(name) {
    const folder = cleanFolder(name);
    if (!folder || !folderExists(folder, await existingImageFolders())) return [];
    const response = await fetch('/api/images/list', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ folder, type: 4, sortField: 'name', sortOrder: 'asc' }) });
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
    return (await response.json()).filter(isSong).map(file => ({ file, url: songUrl(folder, file) }));
}

/** Puts one song in the folder (made when it is not there yet). Throws with a reason when it cannot. */
export async function addSong(name, file) {
    const folder = cleanFolder(name);
    if (!folder) throw new Error('the music folder has no name');
    if (!isSong(file.name)) throw new Error('that is not a sound file (mp3, wav, ogg, flac, aac or m4a)');
    const data = await new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1] || ''); r.onerror = () => fail(new Error('the file could not be read')); r.readAsDataURL(file); });
    const dot = file.name.lastIndexOf('.');
    const response = await fetch('/api/images/upload', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ image: data, format: file.name.slice(dot + 1).toLowerCase(), filename: file.name, ch_name: folder }) });
    if (!response.ok) throw new Error(response.status === 413 ? 'the file is too big for SillyTavern' : `the server answered ${response.status}`);
}
