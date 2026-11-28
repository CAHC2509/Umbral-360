import type { AvatarMood, AvatarStage, VoiceSource } from '@umbral/avatar';
import type { PortraitFraming } from '@umbral/avatar/portrait';
import { PortraitAnimator } from '@umbral/avatar/portrait';
import type { Avatar, AvatarPortrait } from '@umbral/schema';
import { cn } from '@umbral/ui';
import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../tour/viewer-context';

const DEFAULT_LOOK = {
  skin: '#D9A27E',
  hair: '#2B1D14',
  hairStyle: 'short',
  outfit: '#3A5BFF',
} as const;

export type AvatarFigureProps = {
  avatar: Avatar;
  mood?: AvatarMood;
  voice?: VoiceSource | null;
  framing?: PortraitFraming;
  cue?: number;
  className?: string;
};

function backdrop(color: string): CSSProperties {
  return {
    background: `radial-gradient(circle at 50% 36%, color-mix(in oklab, ${color} 62%, white 8%) 0%, color-mix(in oklab, ${color} 34%, #10141c) 58%, #10141c 100%)`,
  };
}

export function AvatarFigure({
  avatar,
  mood = 'idle',
  voice = null,
  framing = 'face',
  cue = 0,
  className,
}: AvatarFigureProps): ReactNode {
  return (
    <div
      data-mood={mood}
      className={cn(
        'relative overflow-hidden rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)] transition-shadow data-[mood=listening]:shadow-[inset_0_0_0_2px_var(--color-accent)] data-[mood=speaking]:shadow-[inset_0_0_0_2px_var(--color-accent)]',
        className,
      )}
      style={backdrop(avatar.color)}
    >
      {avatar.portrait ? (
        <PortraitCanvas
          avatarId={avatar.id}
          portrait={avatar.portrait}
          mood={mood}
          voice={voice}
          framing={framing}
          cue={cue}
          label={avatar.name}
        />
      ) : (
        <StageFallback avatar={avatar} mood={mood} voice={voice} />
      )}
    </div>
  );
}

function PortraitCanvas({
  avatarId,
  portrait,
  mood,
  voice,
  framing,
  cue,
  label,
}: {
  avatarId: string;
  portrait: AvatarPortrait;
  mood: AvatarMood;
  voice: VoiceSource | null;
  framing: PortraitFraming;
  cue: number;
  label: string;
}): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animatorRef = useRef<PortraitAnimator | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const animator = new PortraitAnimator({
      canvas,
      portrait,
      seed: avatarId,
      framing,
      reducedMotion: prefersReducedMotion(),
    });
    animatorRef.current = animator;
    return () => {
      animator.dispose();
      animatorRef.current = null;
    };
  }, [avatarId, portrait, framing]);

  useEffect(() => {
    animatorRef.current?.setMood(mood);
  }, [mood, portrait, framing]);

  useEffect(() => {
    animatorRef.current?.setVoice(voice);
  }, [voice, portrait, framing]);

  useEffect(() => {
    if (cue > 0) animatorRef.current?.play('signature');
  }, [cue]);

  return (
    <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 size-full" />
  );
}

function StageFallback({
  avatar,
  mood,
  voice,
}: {
  avatar: Avatar;
  mood: AvatarMood;
  voice: VoiceSource | null;
}): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<AvatarStage | null>(null);
  const moodRef = useRef(mood);
  const voiceRef = useRef(voice);

  useEffect(() => {
    moodRef.current = mood;
    stageRef.current?.setMood(mood);
  }, [mood]);

  useEffect(() => {
    voiceRef.current = voice;
    stageRef.current?.setVoice(voice);
  }, [voice]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let active = true;
    void import('@umbral/avatar').then(({ AvatarStage: Stage }) => {
      if (!active) return;
      const stage = new Stage({
        container,
        look: avatar.look ?? { ...DEFAULT_LOOK, outfit: avatar.color },
        modelUrl: avatar.modelUrl,
        accent: avatar.color,
        reducedMotion: prefersReducedMotion(),
      });
      stage.setMood(moodRef.current);
      stage.setVoice(voiceRef.current);
      stageRef.current = stage;
    });
    return () => {
      active = false;
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, [avatar]);

  return <div ref={containerRef} className="absolute inset-0" />;
}
