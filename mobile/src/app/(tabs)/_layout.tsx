/** The public app: five short, concrete tabs (Apple HIG: navigation only, few items, always visible). */
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';

import { chatSeen, myChat, readPublic } from '@/lib/chat';
import { can, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';
import { PillTabBar, type TabDef } from '@/ui/tabbar';

export default function PublicTabs() {
  const [unread, setUnread] = useState(0);
  const { session, profile } = useSession();
  const member = !!session && !!profile && !can.staff(profile);
  // A small badge when the team has replied — to this member, or to this phone's chat.
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        if (member) {
          const { data } = await supabase.from('chat_threads').select('unread_member').eq('kind', 'xubin').eq('member_id', profile!.id).maybeSingle();
          if (alive) setUnread(data?.unread_member || 0);
          return;
        }
        const c = myChat();
        if (!c) return;
        const msgs = await readPublic(c.token, chatSeen.get());
        if (alive) setUnread(msgs.filter((m) => m.sender === 'shaqaale').length);
      } catch { /* offline */ }
    };
    check();
    const id = setInterval(check, 30_000);
    return () => { alive = false; clearInterval(id); };
  }, [member, profile]);
  const tabs: TabDef[] = [
    { name: 'index', title: tr('Hoyga', 'Home'), icon: 'home' },
    { name: 'ololeyaasha', title: tr('Ololeyaal', 'Campaigns'), icon: 'flag' },
    { name: 'bulshada', title: tr('Bulshada', 'Community'), icon: 'people' },
    { name: 'wadahadal', title: tr('Wada-hadal', 'Chat'), icon: 'chat', badge: unread },
    { name: 'aniga', title: tr('Aniga', 'Me'), icon: 'user' },
  ];
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <PillTabBar {...p} tabs={tabs} />}>
      {tabs.map((x) => <Tabs.Screen key={x.name} name={x.name} options={{ title: x.title }} listeners={x.name === 'wadahadal' ? { tabPress: () => setUnread(0) } : undefined} />)}
    </Tabs>
  );
}
