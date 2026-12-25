/** A photo is sent with this many dots at most; the server makes the last size. */
const PHOTO_SIDE = 2000;
/**
 * How clear the small video can be: as good as before while it is short; the longer it is, the less room every second has in the file
 * (owner, 25/12/2026). A little stays free, because no phone meets the number exactly.
 */
export function videoQuality(seconds: number, bytes: number): { picture: number; sound: number; side: number; frames: number } {
  const room = (bytes * 0.9 * 8) / Math.max(1, seconds);
  const sound = room > 900_000 ? 96_000 : room > 300_000 ? 48_000 : 24_000;
  const picture = Math.round(Math.max(50_000, Math.min(2_200_000, room - sound)));
  const side = picture >= 1_100_000 ? 1280 : picture >= 600_000 ? 960 : picture >= 300_000 ? 640 : 480;
  return { picture, sound, side, frames: picture >= 600_000 ? 30 : 15 };
}
/** H.264 plays on every phone; the last one is for browsers that cannot write it. */
const VIDEO_TYPES = ['video/mp4;codecs=avc1.4D401F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=vp9,opus'];
/** No picture came for so long: the phone does not play this video (or the app went to the back). */
const STUCK_MS = 8000;

const canvasOf = (width: number, height: number, side: number) => {
  const by = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement('canvas');
  // Video needs even numbers.
  canvas.width = Math.max(2, Math.round((width * by) / 2) * 2);
  canvas.height = Math.max(2, Math.round((height * by) / 2) * 2);
  return canvas;
};

/** A photo of the phone (often 5 MB and more) made small before it is sent; the GPS place stays behind too. Not possible = as it is. */
export async function smallPhoto(file: Blob): Promise<Blob> {
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = canvasOf(picture.width, picture.height, PHOTO_SIDE);
    const pen = canvas.getContext('2d');
    if (!pen) return file;
    pen.fillStyle = '#ffffff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const small = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    return small && (small.size < file.size || !/^image\/(jpeg|png|webp)$/.test(file.type)) ? small : file;
  } catch {
    return file;
  }
}

/** The seconds of a video, or null when this phone cannot read it. */
export function videoSeconds(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const end = (seconds: number | null) => {
      clearTimeout(late);
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    const late = setTimeout(() => end(null), STUCK_MS);
    video.preload = 'metadata';
    video.onloadedmetadata = () => end(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null);
    video.onerror = () => end(null);
    video.src = url;
  });
}

/**
 * A video made small on the phone itself: it is played once, unseen and unheard, and recorded again, in 720p or less, so that it
 * fits in `most` bytes. It takes as long as the video. null = this browser cannot do it, or it does not fit.
 */
export async function smallVideo(file: Blob, most: number, progress: (done: number) => void): Promise<Blob | null> {
  const type = typeof MediaRecorder === 'undefined' ? undefined : VIDEO_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) return null;
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  const sound = new AudioContext();
  let frame = 0;
  try {
    video.playsInline = true;
    video.src = url;
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = reject;
      setTimeout(reject, STUCK_MS);
    });
    if (!video.videoWidth) return null;
    const quality = videoQuality(Number.isFinite(video.duration) ? video.duration : 60, most);
    const canvas = canvasOf(video.videoWidth, video.videoHeight, quality.side);
    const pen = canvas.getContext('2d', { alpha: false });
    if (!pen) return null;
    const film = canvas.captureStream(quality.frames);
    // The sound goes only into the new video, not to the loudspeaker.
    const into = sound.createMediaStreamDestination();
    sound.createMediaElementSource(video).connect(into);
    await sound.resume();
    for (const track of into.stream.getAudioTracks()) film.addTrack(track);
    const recorder = new MediaRecorder(film, { mimeType: type, videoBitsPerSecond: quality.picture, audioBitsPerSecond: quality.sound });
    const parts: Blob[] = [];
    let bytes = 0;
    const done = new Promise<boolean>((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) parts.push(e.data);
        bytes += e.data.size;
        // It will not fit any more: no use to play it to the end.
        if (bytes > most) resolve(false);
      };
      let stuck = setTimeout(() => resolve(false), STUCK_MS);
      recorder.onerror = () => resolve(false);
      recorder.onstop = () => resolve(true);
      video.onended = () => recorder.stop();
      video.ontimeupdate = () => {
        clearTimeout(stuck);
        stuck = setTimeout(() => resolve(false), STUCK_MS);
        progress(Math.min(1, video.currentTime / (video.duration || 1)));
      };
      const draw = () => {
        pen.drawImage(video, 0, 0, canvas.width, canvas.height);
        frame = requestAnimationFrame(draw);
      };
      draw();
    });
    recorder.start(1000);
    await video.play();
    if (!(await done)) return null;
    const small = new Blob(parts, { type: 'video/mp4' });
    return small.size > 0 && small.size < file.size ? small : null;
  } catch {
    return null;
  } finally {
    cancelAnimationFrame(frame);
    video.pause();
    video.removeAttribute('src');
    void sound.close();
    URL.revokeObjectURL(url);
  }
}
