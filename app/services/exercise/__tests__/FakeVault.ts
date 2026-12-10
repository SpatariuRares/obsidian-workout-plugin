import { TFile, TFolder } from "obsidian";

type Frontmatter = Record<string, unknown> | undefined;
type Listener = { source: "vault" | "metadataCache"; name: string; cb: (...args: unknown[]) => void };

/**
 * In-memory stand-in for the parts of Obsidian's vault and metadataCache that
 * read notes and their frontmatter. Changes fire the same events Obsidian
 * does, so modules that watch the vault can be tested through it.
 */
export class FakeVault {
  private readonly notes = new Map<
    string,
    { file: TFile; frontmatter: Frontmatter; content?: string }
  >();
  private readonly listeners: Listener[] = [];
  /** Folders made with `createFolder`; others exist through their notes */
  private readonly folders = new Set<string>();

  readonly app = {
    vault: {
      getMarkdownFiles: (): TFile[] =>
        Array.from(this.notes.values()).map((n) => n.file),
      /** A note, or a folder with its files and subfolders built from the notes' paths */
      getAbstractFileByPath: (path: string): TFile | TFolder | null =>
        this.notes.get(path)?.file ?? this.folder(path),
      getFolderByPath: (path: string): TFolder | null => this.folder(path),
      getFileByPath: (path: string): TFile | null =>
        this.notes.get(path)?.file ?? null,
      on: (name: string, cb: (...args: unknown[]) => void) =>
        this.listen("vault", name, cb),
      read: async (file: TFile): Promise<string> =>
        this.notes.get(file.path)?.content ?? "",
      cachedRead: async (file: TFile): Promise<string> =>
        this.notes.get(file.path)?.content ?? "",
      /** Stores the text; its frontmatter is not parsed (read it with `content`) */
      create: async (path: string, content: string): Promise<TFile> => {
        if (this.notes.has(path)) throw new Error(`File already exists: ${path}`);
        const file = this.makeFile(path);
        this.notes.set(path, { file, frontmatter: undefined, content });
        this.emit("vault", "create", file);
        return file;
      },
      createFolder: async (path: string): Promise<void> => {
        this.folders.add(path);
      },
      modify: async (file: TFile, content: string): Promise<void> => {
        const note = this.notes.get(file.path);
        if (!note) throw new Error(`No note at ${file.path}`);
        note.content = content;
        this.emit("vault", "modify", file);
      },
      /** Atomic read-modify-write of the note's text */
      process: async (
        file: TFile,
        fn: (content: string) => string,
      ): Promise<string> => {
        const note = this.notes.get(file.path);
        if (!note) throw new Error(`No note at ${file.path}`);
        note.content = fn(note.content ?? "");
        this.emit("vault", "modify", file);
        return note.content;
      },
    },
    fileManager: {
      processFrontMatter: async (
        file: TFile,
        fn: (frontmatter: Record<string, unknown>) => void,
      ): Promise<void> => {
        const note = this.notes.get(file.path);
        if (!note) throw new Error(`No note at ${file.path}`);
        // A copy, so a callback that throws changes nothing (JSON: jsdom has no structuredClone)
        const frontmatter = JSON.parse(JSON.stringify(note.frontmatter ?? {})) as Record<
          string,
          unknown
        >;
        fn(frontmatter);
        note.frontmatter = frontmatter;
        this.emit("metadataCache", "changed", file);
      },
      trashFile: async (file: TFile): Promise<void> => this.remove(file.path),
      /** Moves the note (Obsidian also updates links to it); fails when the path is taken */
      renameFile: async (file: TFile, newPath: string): Promise<void> => {
        if (!this.notes.has(file.path)) throw new Error(`No note at ${file.path}`);
        if (this.notes.has(newPath)) throw new Error(`File already exists: ${newPath}`);
        this.rename(file.path, newPath);
      },
    },
    metadataCache: {
      getFileCache: (file: TFile) => {
        const note = this.notes.get(file.path);
        return note ? { frontmatter: note.frontmatter } : null;
      },
      on: (name: string, cb: (...args: unknown[]) => void) =>
        this.listen("metadataCache", name, cb),
    },
  };

  constructor(notes: Record<string, Frontmatter> = {}) {
    for (const [path, frontmatter] of Object.entries(notes)) {
      this.notes.set(path, { file: this.makeFile(path), frontmatter });
    }
  }

  /** Creates the note, or replaces its frontmatter */
  write(path: string, frontmatter?: Frontmatter): TFile {
    const existing = this.notes.get(path);
    const file = existing?.file ?? this.makeFile(path);
    this.notes.set(path, { file, frontmatter });
    if (!existing) this.emit("vault", "create", file);
    this.emit("metadataCache", "changed", file);
    return file;
  }

  /** Creates or replaces a note with its text and frontmatter, without events */
  note(path: string, content: string, frontmatter?: Frontmatter): TFile {
    const file = this.notes.get(path)?.file ?? this.makeFile(path);
    this.notes.set(path, { file, frontmatter, content });
    return file;
  }

  /** A folder that exists even without notes in it */
  folderAt(path: string): void {
    this.folders.add(path);
  }

  remove(path: string): void {
    const note = this.notes.get(path);
    if (!note) return;
    this.notes.delete(path);
    this.emit("vault", "delete", note.file);
  }

  rename(from: string, to: string): void {
    const note = this.notes.get(from);
    if (!note) return;
    this.notes.delete(from);
    Object.assign(note.file, describe(to));
    this.notes.set(to, note);
    this.emit("vault", "rename", note.file, from);
  }

  /** Paths of every note, sorted */
  paths(): string[] {
    return Array.from(this.notes.keys()).sort();
  }

  frontmatter(path: string): Frontmatter {
    return this.notes.get(path)?.frontmatter;
  }

  /** The note's text (from `vault.create`, `modify` or `process`) */
  content(path: string): string | undefined {
    return this.notes.get(path)?.content;
  }

  file(path: string): TFile {
    const note = this.notes.get(path);
    if (!note) throw new Error(`No note at ${path}`);
    return note.file;
  }

  private folder(path: string): TFolder | null {
    const prefix = `${path}/`;
    const inside = Array.from(this.notes.values()).filter((n) =>
      n.file.path.startsWith(prefix),
    );
    if (inside.length === 0 && !this.folders.has(path)) return null;
    const folder = Object.assign(new TFolder(), {
      path,
      name: path.split("/").pop() ?? path,
      children: [] as (TFile | TFolder)[],
    });
    const subfolders = new Set<string>();
    for (const { file } of inside) {
      const rest = file.path.slice(prefix.length);
      if (rest.includes("/")) subfolders.add(rest.split("/")[0]);
      else folder.children.push(file);
    }
    for (const name of subfolders) {
      const sub = this.folder(`${prefix}${name}`);
      if (sub) folder.children.push(sub);
    }
    return folder;
  }

  /** A file whose `parent` is the folder its path is in (null at the root) */
  private makeFile(path: string): TFile {
    const file = Object.assign(new TFile(), describe(path));
    Object.defineProperty(file, "parent", {
      get: (): TFolder | null => {
        const slash = file.path.lastIndexOf("/");
        return slash > 0 ? this.folder(file.path.slice(0, slash)) : null;
      },
    });
    return file;
  }

  private listen(source: Listener["source"], name: string, cb: Listener["cb"]) {
    const listener = { source, name, cb };
    this.listeners.push(listener);
    return listener;
  }

  private emit(source: Listener["source"], name: string, ...args: unknown[]) {
    this.listeners
      .filter((l) => l.source === source && l.name === name)
      .forEach((l) => l.cb(...args));
  }
}

function describe(path: string) {
  const name = path.split("/").pop() ?? path;
  const dot = name.lastIndexOf(".");
  return {
    path,
    name,
    basename: dot > 0 ? name.slice(0, dot) : name,
    extension: dot > 0 ? name.slice(dot + 1) : "",
  };
}
