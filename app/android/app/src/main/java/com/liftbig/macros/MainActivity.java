package com.liftbig.macros;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Behind the system bars on every Android version, as from 15 on; the
        // pages keep clear of the bars themselves. After super, which sets the
        // theme: before it Android adds a title bar.
        EdgeToEdge.enable(this);
    }
}
