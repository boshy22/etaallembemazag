package com.etaallembemazag.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/* بيفتح الموقع بمحرك Chrome (Custom Tab) عشان تسجيل Google يشتغل */
public class MainActivity extends Activity {

    private static final String HOME =
        "https://boshy22.github.io/etaallembemazag/";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(HOME));
        Bundle extras = new Bundle();
        extras.putBinder("android.support.customtabs.extra.SESSION", null);
        intent.putExtras(extras);
        intent.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", 0xFF5721CF);
        intent.setPackage("com.android.chrome");

        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            intent.setPackage(null);      // لو Chrome مش موجود: المتصفح الافتراضي
            startActivity(intent);
        }
        finish();
    }
}
