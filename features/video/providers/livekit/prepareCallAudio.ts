import {
  ExternalE2EEKeyProvider,
  Room,
  VideoPresets,
  createLocalTracks,
  type AudioCaptureOptions,
  type LocalTrack,
  type RoomOptions,
} from 'livekit-client';

export const CALL_AUDIO_CAPTURE: AudioCaptureOptions = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

/**
 * Same as the phone apps and CastLooms: 540p at up to 800 kb/s, layers nobody is
 * watching switched off, and only as much incoming video as the tile can show.
 * The library's 720p at 1.7 Mb/s filled weak uploads and the voice broke up.
 */
const CALL_ROOM_OPTIONS: RoomOptions = {
  adaptiveStream: true,
  dynacast: true,
  videoCaptureDefaults: { resolution: VideoPresets.h540.resolution },
  publishDefaults: { videoEncoding: VideoPresets.h540.encoding, simulcast: true },
};

export type PreparedLiveKitJoin = {
  room: Room;
  tracks: LocalTrack[];
};

export async function connectLiveKitWithPreparedAudio(options: {
  serverUrl: string;
  token: string;
  video: boolean;
  roomOptions?: RoomOptions;
  encryptionKey?: string;
}): Promise<PreparedLiveKitJoin> {
  const { serverUrl, token, video, roomOptions, encryptionKey } = options;
  const key = encryptionKey?.trim();

  const keyProvider = key ? new ExternalE2EEKeyProvider() : undefined;
  const worker = key
    ? new Worker(new URL('livekit-client/e2ee-worker', import.meta.url))
    : undefined;

  const room = new Room({
    ...CALL_ROOM_OPTIONS,
    ...roomOptions,
    audioCaptureDefaults: {
      ...CALL_AUDIO_CAPTURE,
      ...(roomOptions?.audioCaptureDefaults ?? {}),
    },
    ...(keyProvider && worker
      ? {
          encryption: {
            keyProvider,
            worker,
          },
        }
      : {}),
  });

  const tracks = await createLocalTracks({
    audio: CALL_AUDIO_CAPTURE,
    video: video ? { resolution: VideoPresets.h540.resolution } : false,
  });

  try {
    if (keyProvider && key) {
      await keyProvider.setKey(key);
      await room.setE2EEEnabled(true);
    }

    await room.connect(serverUrl, token);

    await Promise.all(
      tracks.map((track) => room.localParticipant.publishTrack(track)),
    );

    await room.startAudio().catch(() => undefined);

    return { room, tracks };
  } catch (err) {
    tracks.forEach((t) => {
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    });
    await room.disconnect().catch(() => undefined);
    worker?.terminate();
    throw err;
  }
}
