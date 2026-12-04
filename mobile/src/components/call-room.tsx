/**
 * The live call (LiveKit). Loaded only in builds with LiveKit's native code —
 * the call screen requires this file lazily, so Expo Go never evaluates it.
 *
 * One person: their picture (or video) fills the screen. More people: a
 * grid of tiles, each with video or a name avatar, and a green ring around
 * whoever is speaking. Controls: mute, camera, flip camera, hang up.
 */
import { AudioSession, isTrackReference, LiveKitRoom, type TrackReferenceOrPlaceholder, useIsSpeaking, useLocalParticipant, useParticipants, useTracks, VideoTrack } from '@livekit/react-native';
import { type Participant, Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';


import { initials } from '@/lib/format';
import { Icon, type IconName } from '@/ui/icon';
import { tap } from '@/ui/kit';

const BG = '#0B2A1E';

type Props = {
  url: string; token: string; video: boolean; title: string; status: string;
  /** Called when I leave; `alone` is true if nobody else was in the room. */
  onLeave: (alone: boolean) => void;
  /** How many other people are in the room (for the caller's "ringing" state and the timer). */
  onPeople?: (others: number) => void;
};

export default function CallRoom(p: Props) {
  useEffect(() => {
    void AudioSession.startAudioSession();
    return () => { void AudioSession.stopAudioSession(); };
  }, []);
  return (
    <LiveKitRoom serverUrl={p.url} token={p.token} connect audio video={p.video}
      options={{ adaptiveStream: true, dynacast: true }} onDisconnected={() => p.onLeave(true)}>
      <Stage {...p} />
    </LiveKitRoom>
  );
}

function Stage({ video, title, status, onLeave, onPeople }: Props) {
  const ins = useSafeAreaInsets();
  const people = useParticipants();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const others = people.filter((x) => !x.isLocal).length;
  const [front, setFront] = useState(true);
  const left = useRef(false);

  useEffect(() => { onPeople?.(others); }, [others, onPeople]);

  const leave = () => {
    if (left.current) return;
    left.current = true;
    tap('medium');
    onLeave(others === 0);
  };

  const remote = tracks.filter((tr) => !tr.participant.isLocal);
  const mine = tracks.find((tr) => tr.participant.isLocal);
  const solo = remote.length <= 1;

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      {remote.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', paddingTop: ins.top + 60, gap: 14 }}>
          <Face name={title} size={120} />
          <Text style={{ fontWeight: '700', fontSize: 26, color: '#FFFFFF' }}>{title}</Text>
          <Text style={{ fontWeight: '600', fontSize: 16, color: 'rgba(255,255,255,0.85)' }}>{status}</Text>
        </View>
      ) : solo ? (
        <View style={{ flex: 1 }}>
          <Tile tr={remote[0]} big />
          <View style={{ position: 'absolute', top: ins.top + 14, left: 0, right: 0, alignItems: 'center' }}>
            <Text style={{ fontWeight: '600', fontSize: 15, color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 6 }}>{status}</Text>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, paddingTop: ins.top + 10, paddingHorizontal: 8, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', gap: 8 }}>
          {remote.slice(0, 8).map((tr) => (
            <View key={tr.participant.identity} style={{ width: remote.length <= 4 ? '48.5%' : '31.8%', aspectRatio: 3 / 4 }}>
              <Tile tr={tr} />
            </View>
          ))}
          {remote.length > 8 ? <Text style={{ color: '#FFFFFF', fontWeight: '600', width: '100%', textAlign: 'center', marginTop: 6 }}>+{remote.length - 8} kale</Text> : null}
          <Text style={{ width: '100%', textAlign: 'center', color: 'rgba(255,255,255,0.8)', fontWeight: '600', marginTop: 4 }}>{status}</Text>
        </View>
      )}

      {video && mine && isCameraEnabled && isTrackReference(mine) ? (
        <View style={{ position: 'absolute', top: ins.top + 16, right: 16, width: 104, height: 150, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)' }}>
          <VideoTrack trackRef={mine} objectFit="cover" mirror={front} style={{ flex: 1 }} />
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingBottom: ins.bottom + 30, paddingTop: 16, paddingHorizontal: 20 }}>
        <Round icon={isMicrophoneEnabled ? 'mic' : 'micOff'} label={isMicrophoneEnabled ? 'Aamusi' : 'Shid'} on={!isMicrophoneEnabled}
          onPress={() => { void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled); }} />
        <Round icon={isCameraEnabled ? 'video' : 'videoOff'} label="Kamarad" on={!isCameraEnabled}
          onPress={() => { void localParticipant.setCameraEnabled(!isCameraEnabled); }} />
        {isCameraEnabled ? (
          <Round icon="flip" label="Beddel" onPress={() => {
            const pub = localParticipant.getTrackPublication(Track.Source.Camera);
            const next = !front;
            void (pub?.track as unknown as { restartTrack?: (o: object) => Promise<void> })?.restartTrack?.({ facingMode: next ? 'user' : 'environment' });
            setFront(next);
          }} />
        ) : null}
        <Round icon="phoneOff" label="Dhammee" danger onPress={leave} />
      </View>
    </View>
  );
}

function Tile({ tr, big }: { tr: TrackReferenceOrPlaceholder; big?: boolean }) {
  const speaking = useIsSpeaking(tr.participant);
  const hasVideo = isTrackReference(tr) && !tr.publication.isMuted;
  return (
    <View style={{ flex: 1, borderRadius: big ? 0 : 16, overflow: 'hidden', backgroundColor: '#143D2D', borderWidth: big ? 0 : 3, borderColor: speaking ? '#13A85F' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {hasVideo ? <VideoTrack trackRef={tr} objectFit="cover" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : <Face name={nameOf(tr.participant)} size={big ? 120 : 64} />}
      {!big ? (
        <View style={{ position: 'absolute', left: 8, bottom: 8, right: 8 }}>
          <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 13, color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>{nameOf(tr.participant)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const nameOf = (x: Participant) => x.name || 'Qof';

function Face({ name, size }: { name: string; size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontWeight: '700', fontSize: size * 0.36, color: '#06713F' }}>{initials(name)}</Text>
    </View>
  );
}

function Round({ icon, label, onPress, on, danger }: { icon: IconName; label: string; onPress: () => void; on?: boolean; danger?: boolean }) {
  const bg = danger ? '#E0434B' : on ? '#FFFFFF' : 'rgba(255,255,255,0.18)';
  return (
    <View style={{ alignItems: 'center', gap: 8, width: 72 }}>
      <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
        style={({ pressed }) => ({ width: 62, height: 62, borderRadius: 31, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1 })}>
        <Icon name={icon} size={26} color={on && !danger ? BG : '#FFFFFF'} width={2} />
      </Pressable>
      <Text style={{ fontWeight: '600', fontSize: 12, color: 'rgba(255,255,255,0.85)' }}>{label}</Text>
    </View>
  );
}
