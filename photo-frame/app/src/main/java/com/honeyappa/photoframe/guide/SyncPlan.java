package com.honeyappa.photoframe.guide;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 드라이브 폴더(원격)와 태블릿(로컬)을 비교해서 무엇을 받고 지울지 정합니다. 순수 계산이라 테스트하기 쉽습니다.
 */
public final class SyncPlan {

    public final List<DriveClient.RemoteFile> toDownload = new ArrayList<>();
    public final List<String> toDelete = new ArrayList<>();
    /** 드라이브에 그대로 있어 손대지 않는 로컬 항목 ID. */
    public final Set<String> keep = new HashSet<>();

    /**
     * @param remote    드라이브 파일들(최근 것부터)
     * @param local     태블릿에 있는 항목
     * @param maxItems  최근 몇 개까지 보관할지
     * @param maxBytes  이보다 큰 파일은 받지 않음
     * @param rejected  받아 봤지만 쓸 수 없던 파일(ID → 그때의 수정 시각). 같은 파일을 매번 다시 받지 않게 합니다.
     */
    public static SyncPlan compute(List<DriveClient.RemoteFile> remote, List<GuideStore.Item> local,
                                   Map<String, String> rejected, int maxItems, long maxBytes, int sdkInt) {
        SyncPlan p = new SyncPlan();
        Map<String, GuideStore.Item> byId = new HashMap<>();
        for (GuideStore.Item i : local) byId.put(i.id, i);

        Set<String> wanted = new HashSet<>();
        int taken = 0;
        for (DriveClient.RemoteFile f : remote) {
            if (taken >= maxItems) break;
            if (GuideNames.kindOf(f.name, f.mimeType, sdkInt) == null) continue;
            if (f.size > maxBytes) continue;
            String bad = rejected.get(f.id);
            if (bad != null && bad.equals(f.modifiedTime)) continue;
            taken++;
            wanted.add(f.id);
            GuideStore.Item have = byId.get(f.id);
            if (have == null || !have.modifiedTime.equals(f.modifiedTime)) {
                p.toDownload.add(f);
            } else {
                p.keep.add(f.id);
            }
        }
        for (GuideStore.Item i : local) {
            if (!wanted.contains(i.id)) p.toDelete.add(i.id);
        }
        return p;
    }
}
