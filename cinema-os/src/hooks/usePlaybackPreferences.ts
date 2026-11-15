import {usePreference} from './usePreference';

// All values stay in the isolated preview namespace, never formal preferences.
export function usePlaybackPreferences(){
 const [resume,setResume]=usePreference<boolean>('playback-resume',true),[autoNext,setAutoNext]=usePreference<boolean>('playback-auto-next',false),[subtitleSize,setSubtitleSize]=usePreference<number>('subtitle-size',30),[engine,setEngine]=usePreference<string>('playback-engine','embedded'),[screenshotFolder,setScreenshotFolder]=usePreference<string>('screenshot-folder','Preview:/Screenshots'),[mouseSeek,setMouseSeek]=usePreference<boolean>('mouse-seek',false);
 return {resume,setResume,autoNext,setAutoNext,subtitleSize:Math.max(20,Math.min(42,subtitleSize)),setSubtitleSize,engine:engine==='independent'?'independent':'embedded',setEngine,screenshotFolder,setScreenshotFolder,mouseSeek,setMouseSeek};
}
export type PlaybackPreferences=ReturnType<typeof usePlaybackPreferences>;
