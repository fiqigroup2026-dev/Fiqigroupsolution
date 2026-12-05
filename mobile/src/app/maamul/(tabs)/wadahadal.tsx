/**
 * Staff chat, three sections:
 *   Caawimaad   help requests — members' help lines and the public (no
 *               account), unread first, live; plus the staff room
 *   Kooxaha     groups (staff moderate all of them) and their own private chats
 *   Warbixinno  reported messages: remove them or mark them reviewed
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { ChatList } from '@/components/chat-list';
import { StaffHeader, StaffScroll } from '@/components/staff';
import { Radius } from '@/constants/theme';
import { dismissReport, removeReported, type Report, reports, type Thread } from '@/lib/chat';
import { useDesk } from '@/lib/desk';
import { ago } from '@/lib/format';
import { useSession } from '@/lib/session';
import { friendly } from '@/lib/supabase';
import { Icon } from '@/ui/icon';
import { Avatar, Button, Card, Empty, Segmented, Tag, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

type Tab = 'caawimaad' | 'kooxaha' | 'warbixinno';

export default function Inbox() {
  const t = useTheme();
  const { desk, refreshing, refresh } = useDesk();
  const [tab, setTab] = useState<Tab>('caawimaad');
  const [f, setF] = useState<'furan' | 'xiran'>('furan');
  const [open, setOpen] = useState<Report[]>([]);
  const threads = (desk?.threads || []).filter((x) => x.kind === 'dadweyne' || x.kind === 'xubin');
  const team = (desk?.threads || []).find((x) => x.kind === 'koox');
  const list = threads.filter((x) => x.status === f).sort((a, b) => (b.unread_staff > 0 ? 1 : 0) - (a.unread_staff > 0 ? 1 : 0) || b.last_message_at.localeCompare(a.last_message_at));
  const waiting = threads.filter((x) => x.status === 'furan' && (x.last_from === 'dadweyne' || x.last_from === 'xubin')).length;

  const loadReports = useCallback(() => { reports().then((r) => setOpen(r)).catch(() => {}); }, []);
  useEffect(() => { const x = setTimeout(loadReports, 0); return () => clearTimeout(x); }, [loadReports]);
  const newReports = open.filter((r) => r.status === 'cusub').length;

  return (
    <StaffScroll refreshing={refreshing} onRefresh={() => { refresh(); loadReports(); }} header={
      <StaffHeader sub={waiting ? `${waiting} qof ayaa sugaya jawaab. Ujeeddadu waa saacad gudaheed.` : 'Qof jawaab sugaya ma jiro.'} />
    }>
      <Segmented<Tab> options={[['caawimaad', `Caawimaad${waiting ? ` · ${waiting}` : ''}`], ['kooxaha', 'Kooxaha'], ['warbixinno', `Warbixinno${newReports ? ` · ${newReports}` : ''}`]]} value={tab} onChange={setTab} />

      {tab === 'caawimaad' ? (
        <>
          {team ? (
            <Card onPress={() => router.push({ pathname: '/maamul/thread/[id]', params: { id: team.id } })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.priTint, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="team" size={22} color={t.pri2} width={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="h3">Qolka shaqaalaha</Txt>
                  <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted }}>{team.last_preview || 'Shaqaalaha oo keliya'} · {ago(team.last_message_at)}</Text>
                </View>
                <Icon name="chevron" size={16} color={t.muted} />
              </View>
            </Card>
          ) : null}
          <Segmented options={[['furan', `Furan · ${threads.filter((x) => x.status === 'furan').length}`], ['xiran', 'La xiray']]} value={f} onChange={setF} />
          {list.length ? (
            <View style={{ borderRadius: Radius.lg, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface, overflow: 'hidden' }}>
              {list.map((x, i) => <Row key={x.id} x={x} last={i === list.length - 1} />)}
            </View>
          ) : <Card><Empty icon="chat" title={f === 'furan' ? 'Codsi furan ma jiro' : 'Weli lama xirin'} text="Xubnaha (khadka caawimaadda) iyo dadweynaha (akoon la’aan) ayaa halkan ka muuqda — si toos ah." /></Card>}
        </>
      ) : tab === 'kooxaha' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Koox cusub" icon="plus" small full={false} style={{ flex: 1 }} onPress={() => router.push('/koox/cusub')} />
            <Button title="Dhammaan kooxaha" icon="people" kind="secondary" small full={false} style={{ flex: 1 }} onPress={() => router.push('/kooxo')} />
          </View>
          <View style={{ marginHorizontal: -20 }}><ChatList staff /></View>
        </>
      ) : (
        <Reports items={open} onChanged={loadReports} />
      )}
    </StaffScroll>
  );
}

function Reports({ items, onChanged }: { items: Report[]; onChanged: () => void }) {
  const t = useTheme();
  const toast = useToast();
  const { profile } = useSession();
  if (!items.length) return <Card><Empty icon="shield" title="Warbixin ma jirto" text="Marka qof uu warbixiyo fariin xun, halkan ayay ka muuqanaysaa — xitaa haddii ay ku jirto wada-hadal gaar ah (nuqul keliya ayaa la arkaa)." /></Card>;
  return (
    <View style={{ gap: 12 }}>
      {items.map((r) => (
        <Card key={r.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Tag text={r.thread_kind === 'gaar' ? 'Wada-hadal gaar ah' : r.thread_kind === 'bulsho' ? 'Koox' : 'Wada-hadal'} tone="info" />
            {r.status === 'cusub' ? <Tag text="Cusub" tone="bad" /> : <Tag text="La eegay" tone="mute" />}
          </View>
          <Text style={{ fontSize: 15.5, lineHeight: 22, color: t.ink }}>“{r.body_snapshot || '—'}”</Text>
          <Text style={{ fontSize: 13, color: t.muted }}>{ago(r.created_at)}{r.reason ? ` · ${r.reason}` : ''}</Text>
          {r.status === 'cusub' ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Tirtir fariinta" kind="danger" small full={false} style={{ flex: 1 }} onPress={() => Alert.alert('Tirtir fariintan?', 'Fariinta waa laga tirtirayaa wada-hadalka; warbixintana waa la xirayaa.', [
                { text: 'Ka noqo', style: 'cancel' },
                { text: 'Tirtir', style: 'destructive', onPress: async () => { try { await removeReported(r.id); toast('Fariinta waa la tirtiray'); onChanged(); } catch (e) { toast(friendly(e as { code?: string; message?: string }), 'bad'); } } },
              ])} />
              <Button title="Waa caadi" kind="secondary" small full={false} style={{ flex: 1 }} onPress={async () => {
                try { await dismissReport(r.id, profile!.id); onChanged(); } catch (e) { toast(friendly(e as { code?: string; message?: string }), 'bad'); }
              }} />
            </View>
          ) : null}
        </Card>
      ))}
      <Text style={{ fontSize: 12.5, color: t.muted, textAlign: 'center', fontWeight: '600' }}>Qof had iyo jeer dhibaato keena? Ka jooji akoonkiisa portalka (Isticmaalayaasha).</Text>
    </View>
  );
}

function Row({ x, last }: { x: Thread; last: boolean }) {
  const t = useTheme();
  const unread = x.unread_staff > 0;
  return (
    <Pressable onPress={() => { tap(); router.push({ pathname: x.kind === 'xubin' ? '/chat/[id]' : '/maamul/thread/[id]', params: { id: x.id } }); }} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: pressed ? t.surface2 : 'transparent', borderBottomWidth: last ? 0 : 1, borderBottomColor: t.line })}>
      <Avatar name={x.name} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 15.5, fontWeight: unread ? '800' : '700', color: t.ink }}>{x.name || 'Qof'}{x.kind === 'xubin' ? ' · Xubin' : ''}</Text>
          <Text style={{ fontSize: 12, color: unread ? t.pri2 : t.muted, fontWeight: unread ? '700' : '400' }}>{ago(x.last_message_at)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 13.5, color: unread ? t.ink2 : t.muted }}>
            {x.last_from === 'shaqaale' ? 'Adiga: ' : ''}{x.last_preview}
          </Text>
          {unread ? <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: t.pri, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.onPri, fontSize: 11.5, fontWeight: '800' }}>{x.unread_staff}</Text></View> : null}
        </View>
      </View>
    </Pressable>
  );
}
