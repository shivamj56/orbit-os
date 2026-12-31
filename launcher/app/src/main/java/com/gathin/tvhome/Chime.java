package com.gathin.tvhome;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;

/** Two soft notes, so that a message for the family is heard from the next room too. Made here: no sound file. */
final class Chime {

    private static final int RATE = 44100;
    private static final double[][] NOTES = {{659.25, 0.00}, {987.77, 0.16}};
    private static final double SECONDS = 1.1;

    private Chime() {
    }

    /** On a thread of its own; it follows the TV's volume, over whatever plays. */
    static void ring() {
        new Thread(() -> {
            AudioTrack track = null;
            try {
                short[] sound = samples();
                track = new AudioTrack.Builder()
                        .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                        .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                        .setTransferMode(AudioTrack.MODE_STATIC)
                        .setBufferSizeInBytes(sound.length * 2)
                        .build();
                track.write(sound, 0, sound.length);
                track.play();
                Thread.sleep((long) (SECONDS * 1000) + 120L);
            } catch (RuntimeException noSound) {
                // The message is on the screen all the same.
            } catch (InterruptedException closing) {
                Thread.currentThread().interrupt();
            } finally {
                if (track != null) track.release();
            }
        }, "chime").start();
    }

    /** Each note a sine with a little of its octave, struck and left to ring out. */
    static short[] samples() {
        short[] out = new short[(int) (RATE * SECONDS)];
        for (int i = 0; i < out.length; i++) {
            double t = (double) i / RATE, sum = 0;
            for (double[] note : NOTES) {
                double at = t - note[1];
                if (at < 0) continue;
                double strike = Math.min(1, at / 0.008), ring = Math.exp(-at * 5.2);
                sum += strike * ring * (Math.sin(2 * Math.PI * note[0] * at) + 0.22 * Math.sin(4 * Math.PI * note[0] * at));
            }
            // The last hundredth of a second fades to nothing, so that the end does not click.
            double end = Math.min(1, (SECONDS - t) / 0.01);
            out[i] = (short) Math.round(Math.max(-1, Math.min(1, sum * 0.26 * end)) * Short.MAX_VALUE);
        }
        return out;
    }
}
