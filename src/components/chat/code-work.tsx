import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type PressableStateCallbackType } from 'react-native';

import { AssistantMarkdown } from '@/components/assistant-markdown';
import { CodeIcon, type CodeIconName } from '@/components/chat/code-icons';
import type { DiffLine } from '@/lib/code/folder';
import { codeModeInfo, type CodeItem, type CodeMode, type CodeWork } from '@/lib/code/task';
import { FONT, usePipColors } from '@/theme/pip';

type Change = Extract<CodeItem, { kind: 'change' }>;

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;
/** a diff shows this many lines before "Show all" */
const LINES_SHOWN = 14;
/** the changed-files card lists this many files before "Show more" */
const FILES_SHOWN = 3;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** A diff's lines in a code box. Added and removed lines carry + and − signs, not only a colour. */
export function DiffBox({ lines }: { lines: DiffLine[] }) {
  const c = usePipColors();
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, LINES_SHOWN);
  return (
    <View style={[styles.diff, { borderColor: c.rim, backgroundColor: c.fieldFocus }]}>
      {shown.map((line, index) => (
        <Text
          key={index}
          style={[
            styles.diffLine,
            { color: line.kind === 'added' ? c.success : line.kind === 'removed' ? c.error : c.muted },
            line.kind === 'added' && { backgroundColor: c.successFill },
            line.kind === 'removed' && { backgroundColor: c.errorFill },
          ]}>
          {`${line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ' '} ${line.text}`}
        </Text>
      ))}
      {lines.length > LINES_SHOWN ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAll(!all)}
          style={(state) => [styles.more, hovered(state) && { backgroundColor: c.field }]}>
          <Text style={[styles.moreText, { color: c.muted }]}>{all ? 'Show less' : `Show all ${lines.length} lines`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Added and removed line counts, in the code font: "+38 −11" */
export function Counts({ added, removed, size = 12 }: { added: number; removed: number; size?: number }) {
  const c = usePipColors();
  return (
    <View style={styles.counts} accessibilityLabel={`${plural(added, 'line')} added, ${removed} removed`}>
      <Text style={[styles.count, { color: c.success, fontSize: size }]}>{`+${added}`}</Text>
      <Text style={[styles.count, { color: c.error, fontSize: size }]}>{`−${removed}`}</Text>
    </View>
  );
}

/** A small "NEW" tag for a file a change created */
export function NewBadge() {
  const c = usePipColors();
  return <Text style={[styles.badge, { color: c.success, borderColor: c.success }]}>NEW</Text>;
}

function Button({
  label,
  onPress,
  primary,
  hint,
  disabled,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  hint?: string;
  disabled?: boolean;
}) {
  const c = usePipColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) =>
        primary
          ? [styles.button, { backgroundColor: state.pressed ? c.buttonPressed : c.button }, disabled && styles.disabled]
          : [
              styles.button,
              styles.secondary,
              { borderColor: c.fieldRim },
              hovered(state) && { backgroundColor: c.field },
              disabled && styles.disabled,
            ]
      }>
      <Text style={[styles.buttonText, { color: primary ? c.buttonText : c.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** One line of what Jarvis looked at: an icon, what it did, and (in the code font) what it looked at */
function ToolRow({ icon, label, detail, title }: { icon: CodeIconName; label: string; detail?: string; title?: string }) {
  const c = usePipColors();
  return (
    <View accessible accessibilityLabel={title ?? (detail ? `${label} ${detail}` : label)} style={styles.toolRow}>
      <CodeIcon name={icon} color={c.faint} size={15} />
      <Text style={[styles.toolLabel, { color: c.muted }]}>{label}</Text>
      {detail ? (
        <Text numberOfLines={1} style={[styles.toolDetail, { color: c.faint }]}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

/** What became of a change, in words (nothing for one the mode made without asking) */
function outcome(change: Change) {
  switch (change.state) {
    case 'allowed':
      return 'Allowed';
    case 'declined':
      return 'Not allowed';
    case 'skipped':
      return 'Not made';
    case 'undone':
      return 'Undone';
    case 'asking':
      return 'Waiting';
    default:
      return '';
  }
}

/** A change after it was answered, or one the mode made: one line that opens to show its lines */
function ChangeRow({ change }: { change: Change }) {
  const c = usePipColors();
  const [open, setOpen] = useState(false);
  const made = change.state === 'allowed' || change.state === 'auto' || change.state === 'undone';
  const verb = change.created ? (made ? 'Created' : 'Wanted to create') : made ? 'Edited' : 'Wanted to edit';
  const result = outcome(change);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${verb} ${change.path}, ${plural(change.added, 'line')} added, ${change.removed} removed${result ? `. ${result}` : ''}. ${open ? 'Hide' : 'Show'} the lines`}
        onPress={() => setOpen(!open)}
        style={(state) => [styles.changeRow, hovered(state) && { backgroundColor: c.field }]}>
        <CodeIcon name="code" color={c.faint} size={15} />
        <Text style={[styles.toolLabel, { color: c.muted }]}>{verb}</Text>
        <Text numberOfLines={1} style={[styles.changePath, { color: change.state === 'undone' || !made ? c.muted : c.ink }]}>
          {change.path}
        </Text>
        {change.created && made && change.state !== 'undone' ? <NewBadge /> : null}
        <Counts added={change.added} removed={change.removed} />
        {result ? <Text style={[styles.outcome, { color: change.state === 'allowed' ? c.success : c.muted }]}>{result}</Text> : null}
        <CodeIcon name={open ? 'chevronDown' : 'chevronRight'} color={c.faint} size={13} />
      </Pressable>
      {change.note ? <Text style={[styles.yourNote, { color: c.muted }]}>{`Your note: ${change.note}`}</Text> : null}
      {open ? <DiffBox lines={change.lines} /> : null}
    </View>
  );
}

/**
 * A change waiting for you (Manual mode): what Jarvis wants to do to which file, the lines, and Deny / Allow once /
 * Always allow. A note you add goes to Jarvis with your answer.
 */
function ApprovalCard({
  change,
  onAnswer,
  onAlwaysAllow,
}: {
  change: Change;
  onAnswer: (allowed: boolean, note?: string) => void;
  onAlwaysAllow: (note?: string) => void;
}) {
  const c = usePipColors();
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const what = change.created ? 'create' : change.title.startsWith('Replace') ? 'replace all of' : 'edit';
  return (
    <View style={[styles.card, { borderColor: c.warning, backgroundColor: c.card }]}>
      <View accessibilityLiveRegion="polite" style={[styles.approvalHead, { backgroundColor: c.warningFill }]}>
        <CodeIcon name="warning" color={c.warning} size={16} />
        <Text style={[styles.approvalTitle, { color: c.ink }]}>
          {`Jarvis wants to ${what} `}
          <Text style={styles.approvalPath}>{change.path}</Text>
        </Text>
        <Counts added={change.added} removed={change.removed} />
      </View>
      <View style={styles.approvalBody}>
        <DiffBox lines={change.lines} />
        <Text style={[styles.why, { color: c.muted }]}>
          {change.created ? 'The file doesn’t exist yet. ' : ''}Manual mode asks before every change, and nothing is saved until you allow it.
        </Text>
        {noteOpen ? (
          <TextInput
            accessibilityLabel="A note for Jarvis, sent with your answer"
            value={note}
            onChangeText={setNote}
            placeholder="Tell Jarvis something with your answer"
            placeholderTextColor={c.placeholder}
            multiline
            maxLength={1_000}
            autoFocus
            style={[styles.noteInput, { color: c.ink, backgroundColor: c.fieldFocus, borderColor: c.fieldRim }]}
          />
        ) : null}
        <View style={styles.actions}>
          <Button label="Deny" onPress={() => onAnswer(false, note)} />
          <Button primary label="Allow once" onPress={() => onAnswer(true, note)} />
          <Button
            label="Always allow"
            hint="Allows this change and switches to Accept edits mode, so Jarvis changes files without asking"
            onPress={() => onAlwaysAllow(note)}
          />
          <View style={styles.grow} />
          {noteOpen ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setNoteOpen(true)}
              style={(state) => [styles.textButton, hovered(state) && { backgroundColor: c.field }]}>
              <Text style={[styles.textButtonLabel, { color: c.muted }]}>+ Add a note</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

type Row = { kind: 'reads'; id: string; targets: string[] } | { kind: 'item'; item: CodeItem };

/** Files read one after another become one line ("Read 3 files") */
function rowsOf(items: CodeItem[]): Row[] {
  const rows: Row[] = [];
  for (const item of items) {
    if (item.kind === 'activity' && item.tool === 'read') {
      const target = item.target ?? item.text.replace(/^Read /, '');
      const last = rows.at(-1);
      if (last?.kind === 'reads') {
        if (!last.targets.includes(target)) last.targets.push(target);
      } else rows.push({ kind: 'reads', id: item.id, targets: [target] });
    } else rows.push({ kind: 'item', item });
  }
  return rows;
}

/**
 * What Jarvis Code did for one reply, above the reply: the files it looked at, each change (a card with Deny and
 * Allow while one waits, in Manual mode; a line you can open once it's answered), and notes on the way.
 */
export function CodeWorkView({
  work,
  dark,
  live,
  onAnswer,
  onAlwaysAllow,
}: {
  work: CodeWork;
  dark: boolean;
  /** this task is running now, so a waiting change can be answered */
  live: boolean;
  onAnswer: (itemId: string, allowed: boolean, note?: string) => void;
  onAlwaysAllow: (itemId: string, note?: string) => void;
}) {
  const c = usePipColors();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.folder, { color: c.faint }]}>{`${work.folder} · ${codeModeInfo(work.mode).label}`}</Text>
      {rowsOf(work.items).map((row) => {
        if (row.kind === 'reads') {
          const [first, second] = row.targets;
          const more = row.targets.length - 2;
          return (
            <ToolRow
              key={row.id}
              icon="file"
              label={`Read ${plural(row.targets.length, 'file')}`}
              detail={`${[first, second].filter(Boolean).join(', ')}${more > 0 ? ` +${more}` : ''}`}
              title={`Read ${row.targets.join(', ')}`}
            />
          );
        }
        const item = row.item;
        switch (item.kind) {
          case 'activity':
            if (item.tool === 'list') return <ToolRow key={item.id} icon="folder" label="Listed" detail={item.target ?? '.'} />;
            if (item.tool === 'search') return <ToolRow key={item.id} icon="search" label="Searched for" detail={`“${item.target ?? ''}”`} />;
            if (item.tool === 'command') return <ToolRow key={item.id} icon="terminal" label={item.text} />;
            return (
              <Text key={item.id} style={[styles.note, { color: c.muted }]}>
                {item.text}
              </Text>
            );
          case 'note':
            return (
              <Text key={item.id} style={[styles.note, { color: item.tone === 'error' ? c.error : c.muted }]}>
                {item.text}
              </Text>
            );
          case 'reply':
            return (
              <View key={item.id} style={styles.reply}>
                <AssistantMarkdown content={item.text} dark={dark} textColor={c.ink} accent={c.ink} border={c.rim} />
              </View>
            );
          case 'change':
            return item.state === 'asking' && live ? (
              <ApprovalCard
                key={item.id}
                change={item}
                onAnswer={(allowed, note) => onAnswer(item.id, allowed, note)}
                onAlwaysAllow={(note) => onAlwaysAllow(item.id, note)}
              />
            ) : (
              <ChangeRow key={item.id} change={item} />
            );
        }
      })}
      {work.activity ? (
        <Text accessibilityLiveRegion="polite" style={[styles.note, { color: c.faint }]}>
          {work.activity}
        </Text>
      ) : null}
      {work.status === 'stopped' ? <Text style={[styles.note, { color: c.muted }]}>Stopped.</Text> : null}
    </View>
  );
}

export type ChangedFile = { path: string; added: number; removed: number; created: boolean; lines: DiffLine[] };

/** The files these replies changed (undone and declined changes left out), with their lines, oldest first */
export function changedFiles(works: (CodeWork | undefined)[]): ChangedFile[] {
  const files = new Map<string, ChangedFile>();
  for (const work of works) {
    for (const item of work?.items ?? []) {
      if (item.kind !== 'change' || (item.state !== 'allowed' && item.state !== 'auto')) continue;
      const before = files.get(item.path);
      files.set(item.path, {
        path: item.path,
        added: (before?.added ?? 0) + item.added,
        removed: (before?.removed ?? 0) + item.removed,
        created: before?.created ?? item.created,
        lines: before ? [...before.lines, { kind: 'same', text: '⋯' }, ...item.lines] : item.lines,
      });
    }
  }
  return [...files.values()];
}

/**
 * Under a finished reply: the files it changed, with Undo and Keep while this page still knows what they replaced,
 * and the plan card after a plan (Plan mode). On narrow screens the files fold into one line.
 */
export function CodeWorkSummary({
  work,
  compact,
  canUndo,
  onUndo,
  onKeep,
  onOpenFile,
  onViewChanges,
  onPlanChoice,
}: {
  work: CodeWork;
  compact: boolean;
  canUndo: boolean;
  onUndo: () => Promise<void>;
  onKeep: () => void;
  /** opens a file in the side panel's editor (left out when no folder is open) */
  onOpenFile?: (path: string) => void;
  onViewChanges: () => void;
  /** the plan card's answer: carry it out in this mode, or keep planning (null); left out when it's not the latest reply */
  onPlanChoice?: (mode: CodeMode | null) => void;
}) {
  const c = usePipColors();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [planAnswer, setPlanAnswer] = useState<string | null>(null);
  const files = work.status === 'working' ? [] : changedFiles([work]);
  const added = files.reduce((sum, file) => sum + file.added, 0);
  const removed = files.reduce((sum, file) => sum + file.removed, 0);
  const undone = work.items.filter((item) => item.kind === 'change' && item.state === 'undone').length;
  const undo = async () => {
    setBusy(true);
    try {
      await onUndo();
    } finally {
      setBusy(false);
    }
  };
  const undoButtons = canUndo ? (
    <View style={styles.headButtons}>
      <Button
        label={busy ? 'Undoing…' : 'Undo'}
        disabled={busy}
        hint="Puts these files back the way they were before this reply"
        onPress={() => void undo()}
      />
      <Button label="Keep" disabled={busy} hint="Keeps the changes; Undo goes away" onPress={onKeep} />
    </View>
  ) : null;

  return (
    <View style={styles.summary}>
      {files.length && compact ? (
        <View style={styles.compactWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Changed ${plural(files.length, 'file')}, ${plural(added, 'line')} added, ${removed} removed. View the changes`}
            onPress={onViewChanges}
            style={(state) => [styles.compactRow, { borderColor: c.rim, backgroundColor: c.card }, hovered(state) && { backgroundColor: c.field }]}>
            <CodeIcon name="code" color={c.muted} size={18} />
            <Text style={[styles.compactTitle, { color: c.ink }]}>{`Changed ${plural(files.length, 'file')}`}</Text>
            <Counts added={added} removed={removed} size={13} />
            <CodeIcon name="chevronRight" color={c.faint} size={16} />
          </Pressable>
          {undoButtons}
        </View>
      ) : files.length ? (
        <View style={[styles.card, { borderColor: c.rim, backgroundColor: c.card }]}>
          <View style={styles.cardHead}>
            <Text style={[styles.cardTitle, { color: c.ink }]}>{`Changed ${plural(files.length, 'file')}`}</Text>
            {undoButtons}
          </View>
          {(all ? files : files.slice(0, FILES_SHOWN)).map((file) => (
            <Pressable
              key={file.path}
              accessibilityRole={onOpenFile ? 'button' : undefined}
              accessibilityLabel={`${file.path}${file.created ? ', new file' : ''}, ${plural(file.added, 'line')} added, ${file.removed} removed${onOpenFile ? '. Open it' : ''}`}
              disabled={!onOpenFile}
              onPress={() => onOpenFile?.(file.path)}
              style={(state) => [styles.fileRow, onOpenFile && hovered(state) && { backgroundColor: c.field }]}>
              <CodeIcon name="code" color={c.faint} size={15} />
              <Text numberOfLines={1} style={[styles.filePath, { color: c.ink }]}>
                {file.path}
              </Text>
              {file.created ? <NewBadge /> : null}
              <Counts added={file.added} removed={file.removed} />
            </Pressable>
          ))}
          {files.length > FILES_SHOWN ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAll(!all)}
              style={(state) => [styles.fileRow, hovered(state) && { backgroundColor: c.field }]}>
              <Text style={[styles.moreText, { color: c.muted }]}>{all ? 'Show fewer' : `Show ${files.length - FILES_SHOWN} more`}</Text>
            </Pressable>
          ) : null}
          <View style={[styles.cardFoot, { borderColor: c.rim }]}>
            <Pressable
              accessibilityRole="link"
              onPress={onViewChanges}
              style={(state) => [styles.textButton, hovered(state) && { backgroundColor: c.field }]}>
              <Text style={[styles.textButtonLabel, { color: c.ink }]}>View changes</Text>
            </Pressable>
            <Counts added={added} removed={removed} />
          </View>
          {canUndo ? (
            <Text style={[styles.cardHint, { color: c.muted }]}>Undo leaves alone files you edited since.</Text>
          ) : null}
        </View>
      ) : null}
      {undone ? <Text style={[styles.note, { color: c.muted }]}>{`Undid ${plural(undone, 'change')}.`}</Text> : null}
      {work.plan && onPlanChoice ? (
        <View style={[styles.card, { borderColor: c.rim, backgroundColor: c.card }]}>
          <Text style={[styles.cardTitle, styles.planTitle, { color: c.ink }]}>Carry out this plan?</Text>
          {planAnswer ? (
            <Text style={[styles.planAnswer, { color: c.muted }]}>{planAnswer}</Text>
          ) : (
            <View style={[styles.actions, styles.planActions]}>
              {(
                [
                  ['Yes, ask me first', 'manual'],
                  ['Yes, accept edits', 'acceptEdits'],
                  ['Keep planning', null],
                ] as const
              ).map(([label, mode], index) => (
                <Button
                  key={label}
                  primary={index === 0}
                  label={label}
                  onPress={() => {
                    setPlanAnswer(
                      mode ? `Carrying it out in ${codeModeInfo(mode).label} mode.` : 'Still planning. Tell Jarvis what to change in the plan.',
                    );
                    onPlanChoice(mode);
                  }}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Where a Jarvis Code chat stands, as a dot with words (never the colour alone) */
export type CodeStatus = 'running' | 'needs' | 'error' | 'idle';
const STATUS_WORDS: Record<CodeStatus, string> = { running: 'Running', needs: 'Needs you', error: 'Error', idle: 'Idle' };

export function CodeStatusPill({ status }: { status: CodeStatus }) {
  const c = usePipColors();
  const color = status === 'running' ? c.success : status === 'needs' ? c.warning : status === 'error' ? c.error : c.faint;
  return (
    <View accessibilityLiveRegion="polite" accessibilityLabel={`Status: ${STATUS_WORDS[status]}`} style={[styles.pill, { borderColor: c.rim }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.pillText, { color: c.muted }]}>{STATUS_WORDS[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginBottom: 10, maxWidth: 760 },
  summary: { gap: 8, marginTop: 4, marginBottom: 6, maxWidth: 760 },
  folder: { fontFamily: FONT.semibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 2 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 26 },
  toolLabel: { fontFamily: FONT.medium, fontSize: 13 },
  toolDetail: { flexShrink: 1, fontFamily: FONT.code, fontSize: 12 },
  note: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  cardHint: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16, paddingHorizontal: 14, paddingBottom: 10 },
  reply: { marginVertical: 2 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30, borderRadius: 6, paddingHorizontal: 4, marginHorizontal: -4 },
  changePath: { flexShrink: 1, fontFamily: FONT.code, fontSize: 12 },
  outcome: { fontFamily: FONT.medium, fontSize: 12 },
  yourNote: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, marginLeft: 23 },
  counts: { flexDirection: 'row', gap: 6 },
  count: { fontFamily: FONT.code },
  badge: { fontFamily: FONT.semibold, fontSize: 10, letterSpacing: 0.4, borderWidth: 1, borderRadius: 4, paddingHorizontal: 4, overflow: 'hidden' },
  card: { borderWidth: 1, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
  cardTitle: { flexGrow: 1, fontFamily: FONT.semibold, fontSize: 14 },
  headButtons: { flexDirection: 'row', gap: 8 },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginTop: 4,
  },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, paddingHorizontal: 14 },
  filePath: { flexShrink: 1, flexGrow: 1, fontFamily: FONT.code, fontSize: 13 },
  approvalHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  approvalTitle: { flex: 1, fontFamily: FONT.semibold, fontSize: 14, lineHeight: 20 },
  approvalPath: { fontFamily: FONT.code, fontSize: 13 },
  approvalBody: { padding: 12, gap: 10 },
  why: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  noteInput: {
    minHeight: 56,
    fontFamily: FONT.regular,
    fontSize: 14,
    lineHeight: 20,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    textAlignVertical: 'top',
  },
  diff: { borderWidth: 1, borderRadius: 10, paddingVertical: 6, overflow: 'hidden' },
  diffLine: { fontFamily: FONT.code, fontSize: 12, lineHeight: 18, paddingHorizontal: 12 },
  more: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 12 },
  moreText: { fontFamily: FONT.medium, fontSize: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  grow: { flexGrow: 1 },
  // 40 pt tall, wide enough for a finger
  button: { minHeight: 40, paddingHorizontal: 16, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  secondary: { borderWidth: 1 },
  disabled: { opacity: 0.5 },
  buttonText: { fontFamily: FONT.medium, fontSize: 14 },
  textButton: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 6 },
  textButtonLabel: { fontFamily: FONT.medium, fontSize: 13 },
  compactWrap: { gap: 8 },
  compactRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, borderWidth: 1, borderRadius: 12 },
  compactTitle: { flex: 1, fontFamily: FONT.semibold, fontSize: 15 },
  planTitle: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  planActions: { paddingHorizontal: 14, paddingBottom: 12, paddingTop: 6 },
  planAnswer: { fontFamily: FONT.medium, fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 26, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontFamily: FONT.medium, fontSize: 12 },
});
