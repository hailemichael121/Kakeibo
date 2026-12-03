package com.kakeibo.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KakeiboWidgetPlugin.class);
        registerPlugin(KakeiboLockPlugin.class);
        registerPlugin(KakeiboSmsInboxPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
