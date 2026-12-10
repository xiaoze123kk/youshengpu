package com.youshengpu.focusprobe;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.IBinder;
import android.util.Log;

/** Independent test competitor: requests focus without opening or foregrounding an Activity. */
public final class FocusService extends Service {
    private AudioManager audio;
    private AudioFocusRequest request;

    @Override public void onCreate() {
        super.onCreate();
        NotificationManager notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel("focus-probe", "Audio focus verification", NotificationManager.IMPORTANCE_LOW));
        startForeground(1, new Notification.Builder(this, "focus-probe")
            .setContentTitle("有声谱音频焦点验证")
            .setSmallIcon(android.R.drawable.ic_media_play).build());
        audio = getSystemService(AudioManager.class);
        request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setOnAudioFocusChangeListener(change -> Log.i("YoushengpuFocusProbe", "focus-change=" + change)).build();
        Log.i("YoushengpuFocusProbe", "focus-request=" + audio.requestAudioFocus(request));
    }
    @Override public int onStartCommand(Intent intent, int flags, int startId) { return START_NOT_STICKY; }
    @Override public void onDestroy() {
        if (audio != null && request != null) audio.abandonAudioFocusRequest(request);
        Log.i("YoushengpuFocusProbe", "focus-released");
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
