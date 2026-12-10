import {AbsoluteFill, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {TransitionSeries, linearTiming} from '@remotion/transitions';
import {wipe} from '@remotion/transitions/wipe';
import {fade} from '@remotion/transitions/fade';
import {Audio} from '@remotion/media';

// Four scenes, two transitions and a hard cut: 120 + 150 + 120 + 90 - 20 - 10 = 450 frames, 15 s at 30 fps.
const TITLE = 120;
const FEATURE = 150;
const STATS = 120;
const LOGO = 90;
const WIPE = 20;
const FADE = 10;
export const LAUNCH_DURATION = TITLE + FEATURE + STATS + LOGO - WIPE - FADE;

const Card: React.FC<{bg: string; fg: string; children: React.ReactNode}> = ({bg, fg, children}) => (
  <AbsoluteFill style={{backgroundColor: bg, color: fg, justifyContent: 'center', alignItems: 'center', fontFamily: 'Helvetica, Arial, sans-serif'}}>
    {children}
  </AbsoluteFill>
);

const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // the headline lands at frame 15
  const s = spring({frame: frame - 15, fps, config: {damping: 12}});
  return (
    <Card bg="#0b0b0b" fg="#ffffff">
      <div style={{fontSize: 110, fontWeight: 800, transform: `scale(${s})`}}>Meet Orbit</div>
    </Card>
  );
};

const Feature: React.FC = () => {
  const frame = useCurrentFrame();
  const lines = ['Plans your week', 'Moves your meetings', 'Guards your focus'];
  return (
    <Card bg="#f2f2f2" fg="#0b0b0b">
      {lines.map((line, i) => {
        // each line pops in 30 frames apart, from frame 30
        const o = interpolate(frame, [30 + i * 30, 36 + i * 30], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
        return (
          <div key={line} style={{fontSize: 64, fontWeight: 700, opacity: o}}>
            {line}
          </div>
        );
      })}
    </Card>
  );
};

const Stats: React.FC = () => {
  const frame = useCurrentFrame();
  // counts up over frames 10 to 70
  const n = Math.round(interpolate(frame, [10, 70], [0, 12000], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}));
  return (
    <Card bg="#1d3cff" fg="#ffffff">
      <div style={{fontSize: 140, fontWeight: 800}}>{n.toLocaleString('en-US')}</div>
      <div style={{fontSize: 44}}>hours of focus saved</div>
    </Card>
  );
};

const Logo: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame, fps, config: {damping: 200}});
  return (
    <Card bg="#ffffff" fg="#0b0b0b">
      <div style={{fontSize: 130, fontWeight: 900, letterSpacing: -4, transform: `scale(${0.8 + 0.2 * s})`}}>orbit</div>
      <div style={{fontSize: 36, opacity: s}}>orbit.example</div>
    </Card>
  );
};

export const Launch: React.FC = () => {
  return (
    <AbsoluteFill>
      {/* Added by the daydream-remotion skill: the music with every sound on its cut, from frame 0. */}
      <Audio src={staticFile('daydream/launch.wav')} />
      <TransitionSeries>
        <TransitionSeries.Sequence durationInFrames={TITLE}>
          <Title />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={wipe()} timing={linearTiming({durationInFrames: WIPE})} />
        <TransitionSeries.Sequence durationInFrames={FEATURE}>
          <Feature />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: FADE})} />
        <TransitionSeries.Sequence durationInFrames={STATS}>
          <Stats />
        </TransitionSeries.Sequence>
        {/* no transition: a hard cut to the logo */}
        <TransitionSeries.Sequence durationInFrames={LOGO}>
          <Logo />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      {/* Voiceover over the feature list. public/voiceover.wav is 4 s of silence: put your own read there. */}
      <Sequence from={130} durationInFrames={120} name="Voiceover" layout="none">
        <Audio src={staticFile('voiceover.wav')} />
      </Sequence>
    </AbsoluteFill>
  );
};
