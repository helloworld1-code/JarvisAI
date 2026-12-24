/**
 * A project folder that only exists in memory, for the tests of Jarvis Code (src/lib/code/folder.ts and task.ts). It
 * opens either the way Chrome and Edge do it (File System Access API) or the way the Mac and Windows app does (Tauri's
 * file plugin), with the same decoding of text as the real ones.
 */
import './app-code.mjs';

const problem = (name) => Object.assign(new Error(name), { name });
const inFolder = (folder, name) => (folder ? `${folder}/${name}` : name);

let disks = 0;
/** Files by path ("src/app.ts": text or bytes); folders exist because a file is in them, or were made empty */
export class Disk {
  constructor(files) {
    this.number = ++disks;
    this.files = new Map(Object.entries(files).map(([path, data]) => [path, Buffer.from(data)]));
    this.folders = new Set(['']);
    /** a test can hold up the disk here, or do something else in the meantime: ('read', 'walk' or 'write', path) */
    this.meanwhile = async () => {};
  }
  kind(path) {
    if (this.files.has(path)) return 'file';
    return this.folders.has(path) || [...this.files.keys()].some((file) => file.startsWith(`${path}/`)) ? 'directory' : null;
  }
  list(folder) {
    const start = folder ? `${folder}/` : '';
    const inside = [...this.files.keys(), ...this.folders].filter((path) => path.startsWith(start) && path !== folder);
    return [...new Set(inside.map((path) => path.slice(start.length).split('/')[0]))].map((name) => [name, this.kind(inFolder(folder, name))]);
  }
}

function browserFile(disk, path, name) {
  return {
    kind: 'file',
    name,
    async getFile() {
      await disk.meanwhile('read', path);
      return new File([disk.files.get(path)], name);
    },
    async createWritable() {
      let written = '';
      return {
        write: async (text) => void (written += text),
        async close() {
          await disk.meanwhile('write', path);
          disk.files.set(path, Buffer.from(new TextEncoder().encode(written)));
        },
        abort: async () => {},
      };
    },
  };
}

function browserFolder(disk, path, name) {
  const find = (child, wanted, make) => {
    const full = inFolder(path, child);
    const kind = disk.kind(full);
    if (kind && kind !== wanted) throw problem('TypeMismatchError');
    if (!kind && !make) throw problem('NotFoundError');
    if (!kind) make(full);
    return wanted === 'file' ? browserFile(disk, full, child) : browserFolder(disk, full, child);
  };
  return {
    kind: 'directory',
    name,
    at: [disk, path],
    isSameEntry: async ({ at }) => at[0] === disk && at[1] === path,
    queryPermission: async () => 'granted',
    async *entries() {
      await disk.meanwhile('walk', path);
      for (const [child, kind] of disk.list(path)) yield [child, find(child, kind)];
    },
    getFileHandle: async (child, options) => find(child, 'file', options?.create && ((full) => disk.files.set(full, Buffer.alloc(0)))),
    async getDirectoryHandle(child, options) {
      await disk.meanwhile('walk', inFolder(path, child));
      return find(child, 'directory', options?.create && ((full) => disk.folders.add(full)));
    },
    removeEntry: async (child) => void disk.files.delete(inFolder(path, child)),
  };
}

function appFiles(disk, root) {
  const inside = (path) => path.slice(root.length + 1);
  const existing = (path) => {
    const kind = disk.kind(inside(path));
    if (!kind) throw new Error('No such file or directory (os error 2)');
    return { isDirectory: kind === 'directory', isFile: kind === 'file', isSymlink: false, size: disk.files.get(inside(path))?.length ?? 0 };
  };
  return {
    dialog: { open: async () => root },
    path: { join: async (...parts) => parts.join('/'), basename: async (path) => path.split('/').at(-1) },
    fs: {
      async lstat(path) {
        if (disk.kind(inside(path)) === 'directory') await disk.meanwhile('walk', inside(path));
        return existing(path);
      },
      async readDir(path) {
        await disk.meanwhile('walk', inside(path));
        return disk.list(inside(path)).map(([name]) => ({ name, ...existing(`${path}/${name}`) }));
      },
      async readTextFile(path) {
        await disk.meanwhile('read', inside(path));
        return new TextDecoder().decode((existing(path), disk.files.get(inside(path))));
      },
      async writeTextFile(path, text) {
        await disk.meanwhile('write', inside(path));
        disk.files.set(inside(path), Buffer.from(new TextEncoder().encode(text)));
      },
      mkdir: async (path) => void disk.folders.add(inside(path)),
    },
  };
}

/** The two ways a folder opens on a computer */
export const PLACES = {
  'Chrome and Edge': (disk, name) => ({ showDirectoryPicker: async () => browserFolder(disk, '', name) }),
  'the Mac and Windows app': (disk, name) => ({ __JARVIS_DESKTOP_FOLDER__: true, __TAURI__: appFiles(disk, `/work/${disk.number}/${name}`) }),
};

/** Opens a folder holding these files (in place of the one that was open), and returns the disk with the app's folder code */
export async function openShop(place, files, name = 'shop') {
  const disk = files instanceof Disk ? files : new Disk(files);
  globalThis.window = PLACES[place](disk, name);
  const folder = await import('../src/lib/code/folder.ts');
  await folder.pickFolder();
  return { disk, folder };
}

/** A file of the folder that is open now, for the editor */
export const fileIn = (folder, path) => ({ folder: folder.openFolder().id, path });
