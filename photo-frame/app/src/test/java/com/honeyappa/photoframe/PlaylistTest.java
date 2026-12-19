package com.honeyappa.photoframe;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import java.util.HashSet;
import java.util.Random;
import java.util.Set;

import org.junit.Test;

public class PlaylistTest {

    @Test
    public void emptyPlaylistIsSafe() {
        Playlist p = new Playlist(new Random(1));
        p.reset(0, true, -1);
        assertEquals(-1, p.next());
        assertEquals(-1, p.previous());
        assertEquals(-1, p.peekNext());
        assertEquals(-1, p.current());
    }

    @Test
    public void sequentialOrderWraps() {
        Playlist p = new Playlist(new Random(1));
        p.reset(3, false, -1);
        assertEquals(0, p.next());
        assertEquals(1, p.next());
        assertEquals(2, p.next());
        assertEquals(0, p.next());
        assertEquals(1, p.completedCycles());
        assertEquals(2, p.previous()); // 처음에서 뒤로 가면 끝으로
    }

    @Test
    public void sequentialStartsFromKeptPhoto() {
        Playlist p = new Playlist(new Random(1));
        p.reset(5, false, 3);
        assertEquals(3, p.current());
        assertEquals(4, p.next());
    }

    @Test
    public void shuffleShowsEveryPhotoOncePerCycle() {
        Playlist p = new Playlist(new Random(42));
        int n = 50;
        p.reset(n, true, -1);
        for (int cycle = 0; cycle < 20; cycle++) {
            Set<Integer> seen = new HashSet<>();
            for (int i = 0; i < n; i++) seen.add(p.next());
            assertEquals("cycle " + cycle, n, seen.size());
        }
    }

    @Test
    public void shuffleNeverRepeatsAcrossCycleBoundary() {
        for (long seed = 0; seed < 300; seed++) {
            Playlist p = new Playlist(new Random(seed));
            p.reset(3, true, -1);
            int last = -1;
            for (int i = 0; i < 30; i++) {
                int cur = p.next();
                assertNotEquals("seed " + seed + " step " + i, last, cur);
                last = cur;
            }
        }
    }

    @Test
    public void peekNextMatchesNextEvenAtCycleEnd() {
        Playlist p = new Playlist(new Random(7));
        p.reset(4, true, -1);
        for (int i = 0; i < 40; i++) {
            int peek = p.peekNext();
            assertEquals(peek, p.next());
        }
    }

    @Test
    public void shuffleKeepsCurrentPhotoAfterReset() {
        Playlist p = new Playlist(new Random(3));
        p.reset(10, true, 6);
        assertEquals(6, p.current());
        assertEquals(0, p.position());
        int next = p.next();
        assertTrue(next != 6);
    }

    @Test
    public void singlePhotoKeepsShowingIt() {
        Playlist p = new Playlist(new Random(3));
        p.reset(1, true, -1);
        assertEquals(0, p.next());
        assertEquals(0, p.next());
        assertEquals(0, p.previous());
    }

    @Test
    public void previousGoesBack() {
        Playlist p = new Playlist(new Random(9));
        p.reset(6, true, -1);
        int a = p.next();
        int b = p.next();
        assertEquals(a, p.previous());
        assertEquals(b, p.next());
    }
}
