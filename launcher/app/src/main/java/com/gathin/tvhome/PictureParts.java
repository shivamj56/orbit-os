package com.gathin.tvhome;

import java.io.ByteArrayOutputStream;

/**
 * A picture on its way from a phone, in parts: one request of the TV's door holds 64 KB (PortalHttp). The parts come in
 * order, each with the picture's own id; a new id starts over, and one that has gone quiet is let go.
 */
final class PictureParts {
    static final int PART_MOST = 48 * 1024, PARTS_MOST = 96;
    private static final long QUIET_MS = 60_000L;

    enum Took { MORE, WHOLE, OUT_OF_ORDER, TOO_LARGE }

    private String id = "";
    private int next, of;
    private long last;
    private ByteArrayOutputStream bytes;

    /** One part. After WHOLE the picture is {@link #take()}'s. */
    synchronized Took add(String id, int part, int of, byte[] data, long now) {
        if (of < 1 || of > PARTS_MOST || data.length == 0 || data.length > PART_MOST) {
            drop();
            return Took.TOO_LARGE;
        }
        if (part == 0) {
            this.id = id;
            this.of = of;
            next = 0;
            bytes = new ByteArrayOutputStream(of * data.length);
        } else if (bytes == null || !id.equals(this.id) || of != this.of || part != next || now - last > QUIET_MS) {
            drop();
            return Took.OUT_OF_ORDER;
        }
        bytes.write(data, 0, data.length);
        last = now;
        next++;
        return next == of ? Took.WHOLE : Took.MORE;
    }

    synchronized byte[] take() {
        byte[] out = bytes == null ? new byte[0] : bytes.toByteArray();
        drop();
        return out;
    }

    private void drop() {
        id = "";
        bytes = null;
        next = 0;
        of = 0;
    }
}
