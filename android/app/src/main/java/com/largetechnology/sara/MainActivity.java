package com.largetechnology.sara;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SaraPhonePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
