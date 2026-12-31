package com.honeyappa.photoframe;

import android.app.ActionBar;
import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.ListView;
import android.widget.TextView;

import com.honeyappa.photoframe.guide.GuideNames;
import com.honeyappa.photoframe.guide.GuideStore;
import com.honeyappa.photoframe.guide.GuideSyncer;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** 받은 안내 목록. 누르면 다시 볼 수 있어요. */
public class GuideListActivity extends Activity {

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<GuideStore.Item> items = new ArrayList<>();
    private Prefs prefs;
    private GuideStore store;
    private TextView status;
    private TextView empty;
    private Button refresh;
    private Adapter adapter;
    private boolean checking;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = new Prefs(this);
        store = GuideSync.store(this);
        ActionBar bar = getActionBar();
        if (bar != null) bar.setDisplayHomeAsUpEnabled(true);
        setContentView(R.layout.activity_guide_list);
        status = (TextView) findViewById(R.id.guide_list_status);
        empty = (TextView) findViewById(R.id.guide_list_empty);
        refresh = (Button) findViewById(R.id.guide_list_refresh);
        ListView list = (ListView) findViewById(R.id.guide_list);
        list.setEmptyView(empty);
        adapter = new Adapter();
        list.setAdapter(adapter);
        list.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            @Override
            public void onItemClick(AdapterView<?> parent, View view, int position, long id) {
                GuideStore.Item it = items.get(position);
                startActivity(GuideActivity.intent(GuideListActivity.this, new String[]{it.id}, false));
                finish(); // 안내가 끝나면 목록이 아니라 사진 액자로 돌아가게
            }
        });
        refresh.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                checkNow();
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        reload();
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() == android.R.id.home) {
            finish();
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    private void reload() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                final List<GuideStore.Item> list = store.items();
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (isFinishing()) return;
                        items.clear();
                        items.addAll(list);
                        adapter.notifyDataSetChanged();
                        updateStatus(null);
                    }
                });
            }
        }, "guide-list").start();
    }

    private void updateStatus(String override) {
        refresh.setEnabled(prefs.guideReady() && !checking);
        if (!prefs.guideReady()) {
            status.setText(R.string.guide_status_not_ready);
            empty.setText(R.string.guide_list_empty_setup);
            return;
        }
        empty.setText(R.string.guide_list_empty);
        if (override != null) {
            status.setText(override);
            return;
        }
        status.setText(GuideStatus.describe(this, prefs));
    }

    private void checkNow() {
        if (checking) return;
        checking = true;
        updateStatus(getString(R.string.guide_status_checking));
        new Thread(new Runnable() {
            @Override
            public void run() {
                final GuideSyncer.Result r = GuideSync.runBlocking(getApplicationContext());
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        checking = false;
                        if (isFinishing()) return;
                        reload();
                        if (r == null) updateStatus(getString(R.string.guide_status_busy));
                    }
                });
            }
        }, "guide-check").start();
    }

    private final class Adapter extends BaseAdapter {
        private final SimpleDateFormat fmt = new SimpleDateFormat("M월 d일 a h:mm", Locale.KOREAN);

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public Object getItem(int position) {
            return items.get(position);
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public View getView(int position, View convertView, ViewGroup parent) {
            View v = convertView != null ? convertView
                    : LayoutInflater.from(GuideListActivity.this).inflate(R.layout.guide_list_row, parent, false);
            GuideStore.Item it = items.get(position);
            ((TextView) v.findViewById(R.id.row_title)).setText(it.title);
            int kind = GuideNames.KIND_VIDEO.equals(it.kind) ? R.string.guide_kind_video
                    : GuideNames.KIND_IMAGE.equals(it.kind) ? R.string.guide_kind_image : R.string.guide_kind_guide;
            long when = GuideSyncer.parseRfc3339(it.createdTime);
            if (when <= 0) when = it.receivedAt;
            ((TextView) v.findViewById(R.id.row_sub)).setText(getString(kind) + "  ·  " + fmt.format(new Date(when)));
            v.findViewById(R.id.row_new).setVisibility(it.seen ? View.GONE : View.VISIBLE);
            return v;
        }
    }
}
