package com.gathin.tvhome;

import android.content.Context;
import android.media.tv.TvInputInfo;
import android.media.tv.TvInputManager;

import java.util.ArrayList;
import java.util.List;

/** The sockets on the back of the TV, HDMI and AV, as the TV lists them: for the Control Center and for the phone. */
final class TvInputs {

    static final class Input {
        final String id, name;
        /** TvInputManager's INPUT_STATE_. */
        final int state;

        Input(String id, String name, int state) {
            this.id = id;
            this.name = name;
            this.state = state;
        }

        boolean connected() {
            return state == TvInputManager.INPUT_STATE_CONNECTED;
        }

        boolean asleep() {
            return state == TvInputManager.INPUT_STATE_CONNECTED_STANDBY;
        }
    }

    private TvInputs() {
    }

    /** In the TV's order; empty on a box that has none. */
    static List<Input> list(Context context) {
        List<Input> out = new ArrayList<>();
        TvInputManager tim = context.getSystemService(TvInputManager.class);
        if (tim == null) return out;
        try {
            for (TvInputInfo info : tim.getTvInputList()) {
                if (!info.isPassthroughInput() || info.isHidden(context) || info.getParentId() != null) continue;
                CharSequence name = info.loadCustomLabel(context);
                if (name == null || name.length() == 0) name = info.loadLabel(context);
                if (name == null || name.length() == 0) continue;
                out.add(new Input(info.getId(), name.toString(), tim.getInputState(info.getId())));
            }
        } catch (RuntimeException unavailable) {
            // As a box without inputs.
        }
        return out;
    }
}
