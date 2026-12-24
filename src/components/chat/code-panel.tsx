import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type PressableStateCallbackType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CodeIcon, type CodeIconName } from '@/components/chat/code-icons';
import { Counts, DiffBox, NewBadge, changedFiles } from '@/components/chat/code-work';
import {
  createEntry,
  folderEntries,
  gitBranch,
  openTextFile,
  saveTextFile,
  subscribeToSaves,
  yourSaves,
  type FolderEntry,
  type OpenFile,
  type OpenFolder,
  type YourSave,
} from '@/lib/code/folder';
import { ranHere, type CodeWork } from '@/lib/code/task';
import { canUseDesktopFolder } from '@/lib/code/desktop-folder';
import { FONT, usePipColors } from '@/theme/pip';

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type SideTab = 'environment' | 'files' | 'changes';

/** What the side panel and the Session info sheet show and do */
export type CodeSideProps = {
  folder: OpenFolder | null;
  /** this browser can open a project folder (Chrome or Edge on a computer) */
  canOpen: boolean;
  /** this chat's Jarvis Code work, for the changes */
  works: (CodeWork | undefined)[];
  /** Jarvis is working, so the folder can't be closed */
  busy: boolean;
  /** the file open in the editor, if any */
  editing: OpenFile | null;
  onEdit: (path: string | null) => void;
  onPickFolder: () => void;
  onCloseFolder: () => void;
};

// ---- data

export function useBranch(folder: OpenFolder | null) {
  const [found, setFound] = useState<{ folder: OpenFolder; branch: string | null } | null>(null);
  useEffect(() => {
    if (!folder) return;
    let current = true;
    void gitBranch().then((branch) => current && setFound({ folder, branch }));
    return () => {
      current = false;
    };
  }, [folder]);
  // a branch read for another folder (before you changed folders) doesn't count
  return found && found.folder === folder ? found.branch : null;
}

const useSaves = () => useSyncExternalStore(subscribeToSaves, yourSaves, yourSaves);

/** The file tree's letters: A for a file made in this chat (by Jarvis or you), M for one changed */
function statusLetters(works: (CodeWork | undefined)[], saves: YourSave[]) {
  const letters = new Map<string, 'A' | 'M'>();
  for (const file of changedFiles(works)) letters.set(file.path, file.created ? 'A' : 'M');
  for (const save of saves) if (!letters.has(save.path)) letters.set(save.path, save.created ? 'A' : 'M');
  return letters;
}

/** The work done in the open folder: the chat may have changed files of the same name in another one */
const worksIn = (folder: OpenFolder | null, works: (CodeWork | undefined)[]) => works.filter((work) => folder && work && ranHere(work, folder));

/** All of this chat's changes: Jarvis's and your own saves, as one count */
function changeTotals(works: (CodeWork | undefined)[], saves: YourSave[]) {
  const files = changedFiles(works);
  const paths = new Set([...files.map((file) => file.path), ...saves.map((save) => save.path)]);
  return {
    added: files.reduce((sum, file) => sum + file.added, 0) + saves.reduce((sum, save) => sum + save.added, 0),
    removed: files.reduce((sum, file) => sum + file.removed, 0) + saves.reduce((sum, save) => sum + save.removed, 0),
    files: paths.size,
  };
}

// ---- small parts

function Section({ title, right, children, first }: { title: string; right?: ReactNode; children: ReactNode; first?: boolean }) {
  const c = usePipColors();
  return (
    <View style={[styles.section, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.rim }]}>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.faint }]}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function SmallButton({
  label,
  onPress,
  primary,
  hint,
  touch,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  hint?: string;
  touch?: boolean;
}) {
  const c = usePipColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      onPress={onPress}
      style={(state) => [
        styles.smallButton,
        touch && styles.touchButton,
        primary
          ? { backgroundColor: state.pressed ? c.buttonPressed : c.button }
          : [{ borderColor: c.fieldRim, borderWidth: 1 }, hovered(state) && { backgroundColor: c.field }],
      ]}>
      <Text style={[styles.smallButtonText, { color: primary ? c.buttonText : c.ink }]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({ icon, label, onPress, touch }: { icon: CodeIconName; label: string; onPress: () => void; touch?: boolean }) {
  const c = usePipColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={touch ? 0 : 6}
      style={(state) => [
        styles.iconButton,
        touch && styles.touchIconButton,
        hovered(state) && { backgroundColor: c.field },
        state.pressed && styles.pressed,
      ]}>
      <CodeIcon name={icon} color={c.muted} size={touch ? 20 : 16} />
    </Pressable>
  );
}

/** One line of the Environment section: an icon, a label, and something on the right */
function EnvRow({ icon, label, code, right }: { icon: CodeIconName; label: string; code?: boolean; right?: ReactNode }) {
  const c = usePipColors();
  return (
    <View style={styles.envRow}>
      <CodeIcon name={icon} color={c.faint} size={16} />
      <Text numberOfLines={1} style={[code ? styles.envCode : styles.envLabel, { color: c.ink }]}>
        {label}
      </Text>
      {right}
    </View>
  );
}

// ---- sections

function EnvironmentSection({
  folder,
  canOpen,
  busy,
  onPickFolder,
  onCloseFolder,
  touch,
  first,
}: CodeSideProps & { touch?: boolean; first?: boolean }) {
  const c = usePipColors();
  const branch = useBranch(folder);
  if (!canOpen) {
    // other browsers, older desktop apps and phones can't open project folders
    return (
      <Section title="Environment" first={first}>
        <Text style={[styles.help, { color: c.muted }]}>
          Project folders open in Chrome or Edge on a computer, or in the JarvisAI app for Mac and Windows. Here you can see what Jarvis changed in
          this chat.
        </Text>
      </Section>
    );
  }
  return (
    <Section title="Environment" first={first}>
      <EnvRow
        icon="computer"
        label="This computer"
        right={<Text style={[styles.meta, { color: c.faint }]}>{canUseDesktopFolder() ? 'In this app' : 'In this browser'}</Text>}
      />
      <EnvRow
        icon="folder"
        label={folder ? folder.name : 'No folder open'}
        right={
          <View style={styles.row}>
            <SmallButton touch={touch} label={folder ? 'Change' : 'Open folder'} primary={!folder} onPress={onPickFolder} />
            {folder && !busy ? (
              <SmallButton touch={touch} label="Close" hint="Closes the folder: Jarvis Code goes back to being a chat" onPress={onCloseFolder} />
            ) : null}
          </View>
        }
      />
      {branch ? <EnvRow icon="branch" label={branch} code /> : null}
      <Text style={[styles.help, { color: c.muted }]}>
        {folder
          ? 'Jarvis reads and edits files only in this folder, and never opens secret files such as .env. Reloading closes it.'
          : canUseDesktopFolder()
            ? 'Pick a folder and Jarvis reads and edits the files in it.'
            : 'Pick a folder and Jarvis reads and edits the files in it. Your browser asks you to allow editing first.'}
      </Text>
    </Section>
  );
}

/** One folder's entries in the file tree; folders open in place */
function TreeLevel({
  path,
  depth,
  refreshKey,
  letters,
  editing,
  onEdit,
  touch,
}: {
  path: string;
  depth: number;
  /** changes when the tree should be read again */
  refreshKey: string;
  letters: Map<string, 'A' | 'M'>;
  editing: string | null;
  onEdit: (path: string) => void;
  touch?: boolean;
}) {
  const c = usePipColors();
  const [entries, setEntries] = useState<FolderEntry[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    let current = true;
    folderEntries(path)
      .then((list) => current && (setEntries(list), setError('')))
      .catch((reason: unknown) => current && setError(message(reason)));
    return () => {
      current = false;
    };
  }, [path, refreshKey]);
  const indent = { paddingLeft: 6 + depth * 16 };
  if (error) return <Text style={[styles.treeNote, indent, { color: c.error }]}>{error}</Text>;
  if (!entries) return <Text style={[styles.treeNote, indent, { color: c.faint }]}>Loading…</Text>;
  if (!entries.length) return <Text style={[styles.treeNote, indent, { color: c.faint }]}>(empty)</Text>;
  return (
    <View>
      {entries.slice(0, 300).map((entry) => {
        const expanded = open.has(entry.path);
        const letter = entry.folder ? undefined : letters.get(entry.path);
        const selected = editing === entry.path;
        return (
          <View key={entry.path}>
            <Pressable
              accessibilityRole="button"
              disabled={entry.secret}
              accessibilityState={entry.folder ? { expanded } : { disabled: entry.secret, selected }}
              accessibilityLabel={
                entry.secret
                  ? `${entry.name}, off limits`
                  : entry.folder
                    ? `Folder ${entry.name}`
                    : `${entry.name}${letter === 'A' ? ', added' : letter === 'M' ? ', changed' : ''}. Open it to edit`
              }
              onPress={() => {
                if (!entry.folder) return onEdit(entry.path);
                setOpen((before) => {
                  const next = new Set(before);
                  if (next.has(entry.path)) next.delete(entry.path);
                  else next.add(entry.path);
                  return next;
                });
              }}
              style={(state) => [
                styles.treeRow,
                touch && styles.touchTreeRow,
                indent,
                selected && { backgroundColor: c.field },
                hovered(state) && !entry.secret && { backgroundColor: c.field },
              ]}>
              {entry.folder ? (
                <CodeIcon name={expanded ? 'chevronDown' : 'chevronRight'} color={c.faint} size={12} />
              ) : (
                <View style={styles.treeSpacer} />
              )}
              <Text numberOfLines={1} style={[styles.treeName, { color: entry.secret ? c.faint : c.ink }]}>
                {entry.folder ? `${entry.name}/` : entry.name}
              </Text>
              {entry.secret ? <Text style={[styles.treeTag, { color: c.faint }]}>off limits</Text> : null}
              {selected && touch ? <CodeIcon name="edit" color={c.muted} size={16} /> : null}
              {letter ? <Text style={[styles.letter, { color: letter === 'A' ? c.success : c.warning }]}>{letter}</Text> : null}
            </Pressable>
            {entry.folder && expanded ? (
              <TreeLevel
                path={entry.path}
                depth={depth + 1}
                refreshKey={refreshKey}
                letters={letters}
                editing={editing}
                onEdit={onEdit}
                touch={touch}
              />
            ) : null}
          </View>
        );
      })}
      {entries.length > 300 ? <Text style={[styles.treeNote, indent, { color: c.faint }]}>{`…and ${entries.length - 300} more`}</Text> : null}
    </View>
  );
}

/** The folder's files: a tree with New file, New folder and Refresh. Opening a file puts it in the editor. */
function FilesTree({
  letters,
  editing,
  onEdit,
  touch,
}: {
  letters: Map<string, 'A' | 'M'>;
  editing: string | null;
  onEdit: (path: string) => void;
  touch?: boolean;
}) {
  const c = usePipColors();
  const [reloads, setReloads] = useState(0);
  const [creating, setCreating] = useState<'file' | 'folder' | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  // read again on Refresh, and after Jarvis (or you) adds or changes a file, so the tree shows it
  const refreshKey = `${reloads}|${[...letters.entries()].join('|')}`;

  const start = (kind: 'file' | 'folder') => {
    setCreating(kind);
    setName('');
    setError('');
  };
  const create = async () => {
    if (!creating) return;
    try {
      const path = await createEntry(name, creating);
      setCreating(null);
      setReloads((count) => count + 1);
      if (creating === 'file') onEdit(path);
    } catch (reason) {
      setError(message(reason));
    }
  };

  return (
    <View style={styles.files}>
      <View style={styles.filesTools}>
        <IconButton touch={touch} icon="newFile" label="New file" onPress={() => start('file')} />
        <IconButton touch={touch} icon="newFolder" label="New folder" onPress={() => start('folder')} />
        <IconButton touch={touch} icon="refresh" label="Refresh the files" onPress={() => setReloads((count) => count + 1)} />
      </View>
      {creating ? (
        <View style={styles.createBox}>
          <TextInput
            accessibilityLabel={creating === 'file' ? 'New file name, with its folder' : 'New folder name, with its parent folder'}
            value={name}
            onChangeText={setName}
            onSubmitEditing={() => void create()}
            placeholder={creating === 'file' ? 'src/new-file.ts' : 'src/new-folder'}
            placeholderTextColor={c.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            style={[styles.input, touch && styles.touchInput, { color: c.ink, backgroundColor: c.fieldFocus, borderColor: c.fieldRim }]}
          />
          <View style={styles.row}>
            <SmallButton touch={touch} primary label={creating === 'file' ? 'Create file' : 'Create folder'} onPress={() => void create()} />
            <SmallButton touch={touch} label="Cancel" onPress={() => setCreating(null)} />
          </View>
          {error ? <Text style={[styles.help, { color: c.error }]}>{error}</Text> : null}
        </View>
      ) : null}
      <TreeLevel path="." depth={0} refreshKey={refreshKey} letters={letters} editing={editing} onEdit={onEdit} touch={touch} />
      <Text style={[styles.help, { color: c.muted }]}>
        {touch ? 'Tap a file to open the editor. Your saves go to the Changes list.' : 'Click a file to edit it. Your saves go to the Changes list.'}
      </Text>
    </View>
  );
}

function ChangesList({
  works,
  saves,
  folder,
  onEdit,
  touch,
}: {
  works: (CodeWork | undefined)[];
  saves: YourSave[];
  folder: OpenFolder | null;
  onEdit: (path: string) => void;
  touch?: boolean;
}) {
  const c = usePipColors();
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const files = changedFiles(works);
  const totals = changeTotals(works, saves);
  const inThisFolder = new Set(changedFiles(worksIn(folder, works)).map((file) => file.path));
  const toggle = (path: string) =>
    setOpen((before) => {
      const next = new Set(before);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  if (!files.length && !saves.length) return <Text style={[styles.help, { color: c.muted }]}>No changes yet.</Text>;
  return (
    <View style={styles.changes}>
      <View style={styles.totals}>
        <Counts added={totals.added} removed={totals.removed} size={13} />
        <Text style={[styles.meta, { color: c.muted }]}>{`· ${plural(totals.files, 'file')}`}</Text>
      </View>
      {files.map((file) => {
        const expanded = open.has(file.path);
        return (
          <View key={file.path}>
            <View style={[styles.changeRow, touch && styles.touchTreeRow]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                accessibilityLabel={`${file.path}, ${plural(file.added, 'line')} added, ${file.removed} removed. ${expanded ? 'Hide' : 'Show'} the lines`}
                onPress={() => toggle(file.path)}
                style={(state) => [styles.changeMain, hovered(state) && { backgroundColor: c.field }]}>
                <CodeIcon name={expanded ? 'chevronDown' : 'chevronRight'} color={c.faint} size={12} />
                <Text numberOfLines={1} style={[styles.changePath, { color: c.ink }]}>
                  {file.path}
                </Text>
                {file.created ? <NewBadge /> : null}
                <Counts added={file.added} removed={file.removed} />
              </Pressable>
              {inThisFolder.has(file.path) ? <SmallButton touch={touch} label="Open" onPress={() => onEdit(file.path)} /> : null}
            </View>
            {expanded ? <DiffBox lines={file.lines} /> : null}
          </View>
        );
      })}
      {saves.length ? (
        <>
          <Text style={[styles.subhead, { color: c.faint }]}>Your edits</Text>
          {saves.map((save) => (
            <View key={save.path} style={[styles.changeRow, touch && styles.touchTreeRow]}>
              <View style={styles.changeMain}>
                <CodeIcon name="edit" color={c.faint} size={12} />
                <Text numberOfLines={1} style={[styles.changePath, { color: c.ink }]}>
                  {save.path}
                </Text>
                {save.created ? <NewBadge /> : null}
                <Counts added={save.added} removed={save.removed} />
              </View>
              {folder ? <SmallButton touch={touch} label="Open" onPress={() => onEdit(save.path)} /> : null}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** A file open in the editor: you change it and press Save. A file Jarvis changed meanwhile isn't overwritten. */
function FileEditor({ file, folder, onClose, touch }: { file: OpenFile; folder: OpenFolder; onClose: () => void; touch?: boolean }) {
  const c = usePipColors();
  const { path } = file;
  const [opened, setOpened] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    let current = true;
    openTextFile(file)
      .then((value) => {
        if (!current) return;
        setOpened(value);
        setText(value);
      })
      .catch((reason: unknown) => current && setStatus(message(reason)));
    return () => {
      current = false;
    };
  }, [file, loads]);
  const load = () => {
    setStatus('');
    setOpened(null);
    setLoads((count) => count + 1);
  };
  const dirty = opened !== null && text !== opened;
  // you opened another folder: the editor stays only for text you haven't saved, so you can copy it
  const folderClosed = file.folder !== folder.id;
  useEffect(() => {
    if (folderClosed && !dirty) onClose();
  }, [folderClosed, dirty, onClose]);
  const save = async () => {
    if (opened === null || !dirty) return;
    try {
      if ((await saveTextFile(file, opened, text)) === 'changed') {
        setStatus('This file changed since you opened it (Jarvis may have edited it), so it wasn’t saved. Copy your text, then reload.');
        return;
      }
      setOpened(text);
      setStatus('Saved.');
    } catch (reason) {
      setStatus(message(reason));
    }
  };
  return (
    <View style={styles.editor}>
      <View style={styles.editorHead}>
        <IconButton touch={touch} icon="back" label={dirty ? 'Back to the files, without saving' : 'Back to the files'} onPress={onClose} />
        <Text numberOfLines={1} style={[styles.editorPath, { color: c.ink }]}>
          {`${path}${dirty ? ' •' : ''}`}
        </Text>
      </View>
      <View style={styles.row}>
        {folderClosed || (opened === null && status) ? null : (
          // (not beside a file that couldn't be opened: there is nothing to save)
          <SmallButton touch={touch} label="Save" primary onPress={() => void save()} hint="Saves your changes to the file in your folder" />
        )}
        {dirty ? <SmallButton touch={touch} label="Revert" onPress={() => opened !== null && (setText(opened), setStatus(''))} /> : null}
        {folderClosed ? null : <SmallButton touch={touch} label="Reload" onPress={load} />}
      </View>
      {folderClosed ? (
        <Text accessibilityLiveRegion="polite" style={[styles.help, { color: c.error }]}>
          This file’s folder was closed, so your changes can’t be saved. Copy your text, or open that folder again.
        </Text>
      ) : status ? (
        <Text accessibilityLiveRegion="polite" style={[styles.help, { color: status === 'Saved.' ? c.success : c.error }]}>
          {status}
        </Text>
      ) : null}
      {opened !== null ? (
        <TextInput
          accessibilityLabel={`Contents of ${path}`}
          value={text}
          onChangeText={setText}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          onKeyPress={(event) => {
            const key = event.nativeEvent as unknown as { key: string; metaKey?: boolean; ctrlKey?: boolean };
            if (key.key === 's' && (key.metaKey || key.ctrlKey)) {
              (event as unknown as { preventDefault(): void }).preventDefault();
              void save();
            }
          }}
          style={[styles.editorText, { color: c.ink, backgroundColor: c.fieldFocus, borderColor: c.fieldRim }]}
        />
      ) : null}
    </View>
  );
}

// ---- the two containers

/**
 * Jarvis Code's side panel on wide screens: Environment (this computer, the folder, its git branch), the folder's
 * Files (which you can open and edit), and this chat's Changes. Its own column beside the chat (never on top of it),
 * a little narrower on smaller screens.
 */
export function CodePanel(props: CodeSideProps & { narrow?: boolean; onClose?: () => void; fill?: boolean }) {
  const c = usePipColors();
  const saves = useSaves();
  const letters = statusLetters(worksIn(props.folder, props.works), saves);
  return (
    <View
      accessibilityLabel="Session panel"
      // fill: inside the wide window's right panel, which gives the width, the edge and the background
      style={props.fill ? styles.fillPanel : [styles.panel, props.narrow && styles.narrowPanel, { borderColor: c.rim, backgroundColor: c.sidebar }]}>
      {props.editing && props.folder ? (
        <FileEditor key={`${props.editing.folder}/${props.editing.path}`} file={props.editing} folder={props.folder} onClose={() => props.onEdit(null)} />
      ) : (
        <ScrollView contentContainerStyle={styles.panelContent}>
          {props.onClose ? (
            <View style={styles.panelTop}>
              <Text accessibilityRole="header" style={[styles.panelTitle, { color: c.ink }]}>
                Session
              </Text>
              <IconButton icon="close" label="Close the session panel" onPress={() => props.onClose?.()} />
            </View>
          ) : null}
          <EnvironmentSection {...props} first />
          {props.folder ? (
            <Section title="Files">
              <FilesTree key={props.folder.id} letters={letters} editing={props.editing?.path ?? null} onEdit={props.onEdit} />
            </Section>
          ) : null}
          <Section title="Changes">
            <ChangesList works={props.works} saves={saves} folder={props.folder} onEdit={props.onEdit} />
          </Section>
        </ScrollView>
      )}
    </View>
  );
}

const TABS: { id: SideTab; label: string }[] = [
  { id: 'environment', label: 'Environment' },
  { id: 'files', label: 'Files' },
  { id: 'changes', label: 'Changes' },
];

/** The same, on narrow screens: a sheet from the bottom with tabs, opened from the header's Session info button */
export function SessionInfoSheet(props: CodeSideProps & { visible: boolean; tab: SideTab; onTab: (tab: SideTab) => void; onClose: () => void }) {
  const c = usePipColors();
  const insets = useSafeAreaInsets();
  const saves = useSaves();
  const branch = useBranch(props.folder);
  const letters = statusLetters(worksIn(props.folder, props.works), saves);
  const totals = changeTotals(props.works, saves);
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      <View style={styles.sheetRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close session info"
          onPress={props.onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
        <View accessibilityViewIsModal style={[styles.sheet, { top: insets.top + 72, backgroundColor: c.page, borderColor: c.rim }]}>
          <View aria-hidden style={styles.handleArea}>
            <View style={[styles.handle, { backgroundColor: c.rim }]} />
          </View>
          <View style={styles.sheetHead}>
            <Text accessibilityRole="header" style={[styles.sheetTitle, { color: c.ink }]}>
              Session info
            </Text>
            <IconButton touch icon="close" label="Close session info" onPress={props.onClose} />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="tablist"
            contentContainerStyle={styles.tabs}
            style={styles.tabsScroll}>
            {TABS.map((tab) => {
              const selected = tab.id === props.tab;
              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    props.onEdit(null);
                    props.onTab(tab.id);
                  }}
                  style={[styles.tab, { borderColor: selected ? c.ink : c.fieldRim, backgroundColor: selected ? c.button : 'transparent' }]}>
                  <Text style={[styles.tabText, { color: selected ? c.buttonText : c.ink }]}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {props.editing && props.folder ? (
            <FileEditor key={`${props.editing.folder}/${props.editing.path}`} touch file={props.editing} folder={props.folder} onClose={() => props.onEdit(null)} />
          ) : (
            <ScrollView style={styles.sheetBody} contentContainerStyle={styles.sheetContent}>
              {props.tab === 'environment' ? <EnvironmentSection {...props} touch first /> : null}
              {props.tab === 'files' ? (
                props.folder ? (
                  <View style={styles.sheetFiles}>
                    <View style={[styles.folderCard, { borderColor: c.rim, backgroundColor: c.card }]}>
                      <CodeIcon name="folder" color={c.muted} size={20} />
                      <View style={styles.folderCardText}>
                        <Text numberOfLines={1} style={[styles.folderCardName, { color: c.ink }]}>
                          {props.folder.name}
                        </Text>
                        {branch ? (
                          <Text numberOfLines={1} style={[styles.envCode, { color: c.muted }]}>
                            {branch}
                          </Text>
                        ) : null}
                      </View>
                      <SmallButton touch label="Change" onPress={props.onPickFolder} />
                    </View>
                    <FilesTree key={props.folder.id} touch letters={letters} editing={props.editing?.path ?? null} onEdit={props.onEdit} />
                  </View>
                ) : (
                  <EnvironmentSection {...props} touch first />
                )
              ) : null}
              {props.tab === 'changes' ? (
                <View style={styles.sheetPad}>
                  <ChangesList
                    touch
                    works={props.works}
                    saves={saves}
                    folder={props.folder}
                    onEdit={(path) => (props.onTab('files'), props.onEdit(path))}
                  />
                </View>
              ) : null}
            </ScrollView>
          )}
          <View style={[styles.sheetFoot, { borderColor: c.rim, paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View>
              <Counts added={totals.added} removed={totals.removed} size={14} />
              <Text style={[styles.meta, { color: c.muted }]}>{`${plural(totals.files, 'file')} changed`}</Text>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  panel: { width: 340, borderLeftWidth: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  narrowPanel: { width: 300 },
  fillPanel: { flex: 1 },
  panelContent: { paddingVertical: 6 },
  panelTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 6 },
  panelTitle: { fontFamily: FONT.semibold, fontSize: 15 },
  section: { paddingHorizontal: 14, paddingVertical: 16, gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 20 },
  sectionTitle: { fontFamily: FONT.semibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase' },
  help: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  meta: { fontFamily: FONT.regular, fontSize: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  envRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  envLabel: { flex: 1, fontFamily: FONT.medium, fontSize: 14 },
  envCode: { flex: 1, fontFamily: FONT.regular, fontSize: 12 },
  smallButton: { minHeight: 30, paddingHorizontal: 12, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  touchButton: { minHeight: 44, paddingHorizontal: 16 },
  smallButtonText: { fontFamily: FONT.medium, fontSize: 13 },
  iconButton: { width: 28, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  touchIconButton: { width: 44, height: 44 },
  pressed: { opacity: 0.7 },
  files: { gap: 6 },
  filesTools: { flexDirection: 'row', gap: 2, marginTop: -4 },
  createBox: { gap: 6 },
  input: { minHeight: 34, fontFamily: FONT.regular, fontSize: 13, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1 },
  touchInput: { minHeight: 44 },
  treeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 26, paddingRight: 8, borderRadius: 6 },
  touchTreeRow: { minHeight: 42 },
  treeSpacer: { width: 12 },
  treeName: { flex: 1, fontFamily: FONT.regular, fontSize: 12 },
  treeTag: { fontFamily: FONT.regular, fontSize: 11 },
  treeNote: { fontFamily: FONT.regular, fontSize: 12, paddingVertical: 4 },
  letter: { width: 14, textAlign: 'center', fontFamily: FONT.medium, fontSize: 12 },
  changes: { gap: 4 },
  totals: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  changeMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingHorizontal: 4, borderRadius: 6 },
  changePath: { flexShrink: 1, flexGrow: 1, fontFamily: FONT.regular, fontSize: 12 },
  subhead: { fontFamily: FONT.semibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', marginTop: 10 },
  editor: { flex: 1, padding: 14, gap: 10 },
  editorHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  editorPath: { flex: 1, fontFamily: FONT.regular, fontSize: 13 },
  editorText: {
    flex: 1,
    minHeight: 280,
    fontFamily: FONT.code,
    fontSize: 12,
    lineHeight: 18,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    textAlignVertical: 'top',
  },
  sheetRoot: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  handleArea: { height: 20, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 4, borderRadius: 2 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingLeft: 16, paddingRight: 6 },
  sheetTitle: { fontFamily: FONT.semibold, fontSize: 17 },
  tabsScroll: { flexGrow: 0 },
  tabs: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  tab: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontFamily: FONT.medium, fontSize: 14 },
  sheetBody: { flex: 1 },
  sheetContent: { paddingBottom: 16 },
  sheetPad: { paddingHorizontal: 16, paddingTop: 12 },
  sheetFiles: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  folderCard: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1 },
  folderCardText: { flex: 1, gap: 2 },
  folderCardName: { fontFamily: FONT.semibold, fontSize: 15 },
  sheetFoot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
