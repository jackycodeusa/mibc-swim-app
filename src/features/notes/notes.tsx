import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, List, ListRow, Section, StatRow, StatTile } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { addNote, getFamilies, getInstructors, getNoteCounts, getNotes, getRequests, getSwimmers, type NoteFilter } from '@/data/api';
import { useFamilyLookup, useSwimmerLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { SelectMenu } from '@/components/controls';
import { Chips } from '@/features/lesson-records/chips';
import { ErrorText, TextBox } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { setupUnfinished } from '@/features/setup/checks';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import type { Note, NoteKind } from '@/types/booking';

// A note's kind is a label, not a status, so every tag is the same quiet grey.
export const NOTE_KIND: Record<NoteKind, { label: string; who: string; tone: 'neutral' }> = {
  praise: { label: 'Praise', who: 'The instructor and managers see this.', tone: 'neutral' },
  feedback: { label: 'Feedback', who: 'The instructor and managers see this.', tone: 'neutral' },
  'family-note': { label: 'Managers only', who: 'Only managers see this. Never the family.', tone: 'neutral' },
  'swimmer-note': { label: 'Staff only', who: 'Instructors and managers see this. Never the family.', tone: 'neutral' },
};

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' });

/** A text box and a Send button for one kind of note. */
function Composer({
  kind,
  target,
  placeholder,
  onSent,
}: {
  kind: NoteKind;
  target: Pick<NoteFilter, 'instructorId' | 'familyId' | 'swimmerId'>;
  placeholder: string;
  onSent?: () => void;
}) {
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <View style={styles.composer}>
      <TextBox
        multiline
        value={body}
        onChangeText={(t) => {
          setBody(t);
          setSent(false);
        }}
        placeholder={placeholder}
        maxLength={2000}
      />
      <ThemedText type="small" themeColor="textSecondary">
        {NOTE_KIND[kind].who}
      </ThemedText>
      <Button
        title={busy ? 'Sending…' : sent ? 'Sent' : 'Send'}
        disabled={!!busy || !body.trim()}
        onPress={async () => {
          if (await run('send', () => addNote({ kind, body, ...target }))) {
            setBody('');
            setSent(true);
            onSent?.();
          }
        }}
      />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

/** A list of notes, newest first. */
export function NoteList({ notes, empty, names, onMore }: { notes: Note[]; empty: string; names?: (n: Note) => string; onMore?: () => void }) {
  return (
    <List empty={empty} onMore={onMore}>
      {notes.map((n) => (
          <ListRow
            key={n.id}
            title={names ? names(n) : n.authorName}
            detail={`${n.body}\n${when(n.createdAt)}`}
            right={<Tag label={NOTE_KIND[n.kind].label} tone={NOTE_KIND[n.kind].tone} />}
          />
      ))}
    </List>
  );
}

/** Inside a card, an empty list is one quiet line rather than a second box. */
function NestedNotes({ notes, empty, names }: { notes: Note[]; empty: string; names?: (n: Note) => string }) {
  if (notes.length === 0) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        {empty}
      </ThemedText>
    );
  }
  return <NoteList notes={notes} empty={empty} names={names} />;
}

/** Family: praise or feedback for an instructor. Their instructors are listed first. */
export function FamilyFeedback({ familyId }: { familyId: string }) {
  const { data: instructors } = useData(() => getInstructors());
  const { data: requests } = useData(() => getRequests({ familyId }), [familyId]);
  const { data: sent } = useData(() => getNotes({ familyId }), [familyId]);
  const mine = new Set((requests ?? []).filter((r) => r.status === 'confirmed').map((r) => r.instructorId));
  const list = [...(instructors ?? [])].filter((i) => i.active && !setupUnfinished(i)).sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  const [instructorId, setInstructorId] = useState<string>();
  const [kind, setKind] = useState<'praise' | 'feedback'>('praise');
  const pick = instructorId ?? list[0]?.id;
  const name = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? '';
  return (
    <View style={styles.wrap}>
      <Section>
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            Instructor
          </ThemedText>
          <SelectMenu
            title="Pick an instructor"
            searchPlaceholder="Search instructors"
            options={list.map((i) => ({ value: i.id, label: i.name, detail: mine.has(i.id) ? 'Teaches your family' : undefined }))}
            value={pick}
            onChange={setInstructorId}
          />
          <Chips
            options={[
              { value: 'praise', label: 'Praise' },
              { value: 'feedback', label: 'Feedback' },
            ]}
            value={kind}
            onChange={setKind}
          />
          {pick && (
            <Composer
              key={`${pick}-${kind}`}
              kind={kind}
              target={{ instructorId: pick }}
              placeholder={kind === 'praise' ? `What did ${name(pick).replace(/^Coach /, '')} do well?` : 'What could be better? Be as specific as you can.'}
            />
          )}
        </Card>
      </Section>
      <Section title="What you’ve sent">
        <NoteList notes={(sent ?? []).filter((n) => n.kind === 'praise' || n.kind === 'feedback')} empty="Nothing sent yet." names={(n) => `To ${name(n.instructorId)}`} />
      </Section>
    </View>
  );
}

/**
 * Instructor: praise and feedback families left for them, staff-only notes on
 * their swimmers, and private notes about a family that only managers read.
 */
export function InstructorNotes({ instructorId }: { instructorId: string }) {
  const { data: aboutMe } = useData(() => getNotes({ instructorId }), [instructorId]);
  const { data: requests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const [swimmerId, setSwimmerId] = useState<string>();
  const [familyId, setFamilyId] = useState<string>();
  const live = (requests ?? []).filter((r) => ['pending', 'approved', 'confirmed'].includes(r.status));
  const swimmerIds = [...new Set(live.map((r) => r.swimmerId))].sort();
  const familyIds = [...new Set(live.map((r) => r.familyId))].sort();
  const { data: swimmers } = useData(() => getSwimmers({ ids: swimmerIds }), [swimmerIds]);
  const { data: families } = useData(() => getFamilies({ ids: familyIds }), [familyIds]);
  const mySwimmers = swimmers ?? [];
  const myFamilies = families ?? [];
  const forMe = (aboutMe ?? []).filter((n) => n.kind === 'praise' || n.kind === 'feedback');
  const sw = swimmerId ?? mySwimmers[0]?.id;
  const fam = familyId ?? myFamilies[0]?.id;
  const { data: swimmerNotes } = useData(() => (sw ? getNotes({ kind: 'swimmer-note', swimmerId: sw }) : Promise.resolve([])), [sw]);
  const { data: familyNotes } = useData(() => (fam ? getNotes({ kind: 'family-note', familyId: fam }) : Promise.resolve([])), [fam]);
  const swimmerName = (id?: string) => swimmers?.find((s) => s.id === id)?.name ?? 'Swimmer';
  const familyName = (id?: string) => families?.find((f) => f.id === id)?.guardianName ?? 'Family';

  return (
    <View style={styles.wrap}>
      {forMe.length > 0 && (
        <StatRow>
          <StatTile value={forMe.filter((n) => n.kind === 'praise').length} label="Praise from families" />
          <StatTile value={forMe.filter((n) => n.kind === 'feedback').length} label="Feedback" />
        </StatRow>
      )}
      <Section title="From families">
        <NoteList notes={forMe} empty="No praise or feedback yet." names={(n) => n.authorName} />
      </Section>

      <Section title="Staff notes on swimmers" hint="Things the next instructor should know.">
        {mySwimmers.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Notes open up once a swimmer books with you.
          </ThemedText>
        ) : (
          <Card>
            <SelectMenu title="Swimmer" searchPlaceholder="Search swimmers" options={mySwimmers.map((s) => ({ value: s.id, label: s.name }))} value={sw} onChange={setSwimmerId} />
            {sw && <Composer key={sw} kind="swimmer-note" target={{ swimmerId: sw }} placeholder={`Note about ${swimmerName(sw)}`} />}
            <NestedNotes notes={(swimmerNotes ?? []).filter((n) => n.swimmerId === sw)} empty="No staff notes on this swimmer yet." names={(n) => n.authorName} />
          </Card>
        )}
      </Section>

      <Section title="Private note about a family" hint="For example, late pickups or no-shows.">
        {myFamilies.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Opens once a family books with you.
          </ThemedText>
        ) : (
          <Card>
            <SelectMenu title="Family" searchPlaceholder="Search families" options={myFamilies.map((f) => ({ value: f.id, label: f.guardianName }))} value={fam} onChange={setFamilyId} />
            {fam && <Composer key={fam} kind="family-note" target={{ familyId: fam }} placeholder={`Private note for managers about ${familyName(fam)}`} />}
            <NestedNotes notes={(familyNotes ?? []).filter((n) => n.familyId === fam)} empty="You haven’t written about this family." names={() => 'You wrote'} />
          </Card>
        )}
      </Section>
    </View>
  );
}

const PAGE = 60;

/** Manager: every piece of praise, feedback and note in one place, with filters. */
export function AllFeedback() {
  const { data: instructors } = useData(() => getInstructors());
  const { data: counts } = useData(() => getNoteCounts());
  const swimmerOf = useSwimmerLookup();
  const familyOf = useFamilyLookup();
  const [kind, setKind] = useState<NoteKind | 'all'>('all');
  const [instructorId, setInstructorId] = useState<string>('all');
  // The instructor filter only applies while its picker shows: notes about
  // families and swimmers aren't about an instructor.
  const byInstructor = kind === 'all' || kind === 'praise' || kind === 'feedback';
  const filter = {
    kind: kind === 'all' ? undefined : kind,
    instructorId: byInstructor && instructorId !== 'all' ? instructorId : undefined,
  };
  const of = JSON.stringify(filter);
  const [pages, setPages] = useState({ of, limit: PAGE });
  const limit = pages.of === of ? pages.limit : PAGE;
  const { data: notes, error: notesError } = useData(() => getNotes({ ...filter, limit }), [of, limit]);
  const about = (n: Note) =>
    n.kind === 'praise' || n.kind === 'feedback'
      ? `${n.authorName} → ${instructors?.find((i) => i.id === n.instructorId)?.name ?? ''}`
      : n.kind === 'swimmer-note'
        ? `${n.authorName} on ${swimmerOf(n.swimmerId)?.name ?? 'a swimmer'}`
        : `${n.authorName} on ${familyOf(n.familyId)?.guardianName ?? 'a family'}`;
  const count = (k: NoteKind) => counts?.[k] ?? 0;
  return (
    <View style={styles.wrap}>
      {Object.values(counts ?? {}).some((n) => n > 0) && (
        <StatRow>
          <StatTile value={count('praise')} label="Praise" />
          <StatTile value={count('feedback')} label="Feedback" />
          <StatTile value={count('family-note')} label="Notes about families" />
          <StatTile value={count('swimmer-note')} label="Swimmer notes" />
        </StatRow>
      )}
      <View style={styles.filters}>
        <View style={styles.filter}>
          <Chips
            options={[
              { value: 'all', label: 'All kinds' },
              { value: 'praise', label: 'Praise' },
              { value: 'feedback', label: 'Feedback' },
              { value: 'family-note', label: 'Managers only' },
              { value: 'swimmer-note', label: 'Swimmer notes' },
            ]}
            value={kind}
            onChange={setKind}
          />
        </View>
        {byInstructor && (
          <View style={styles.filter}>
            <SelectMenu
              title="Instructor"
              searchPlaceholder="Search instructors"
              options={[{ value: 'all', label: 'All instructors' }, ...(instructors ?? []).map((i) => ({ value: i.id, label: i.name }))]}
              value={instructorId}
              onChange={setInstructorId}
            />
          </View>
        )}
      </View>
      {notes ? (
        <NoteList
          notes={notes}
          empty="Nothing here yet."
          names={about}
          onMore={notes.length === limit ? () => setPages({ of, limit: limit * 2 }) : undefined}
        />
      ) : notesError ? (
        <LoadError what="Feedback and notes" error={notesError} />
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Loading…
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  composer: { gap: Spacing.two },
  // Two filters side by side on a computer, each full width on a phone.
  filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: Spacing.two, maxWidth: 576 },
  filter: { flexGrow: 1, flexBasis: 220 },
});
