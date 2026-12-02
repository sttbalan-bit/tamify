package com.tamify.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class TamifyLocalStoreTest {
    @get:Rule
    val tmp = TemporaryFolder()

    @Test
    fun recentsAreMostRecentFirstAndCapped() {
        val s = TamifyLocalStore(tmp.newFile("s.json"), maxRecents = 3)
        (1..5).forEach { s.recordOpen("u$it", "d$it", it, now = it.toLong()) }
        assertEquals(listOf("u5", "u4", "u3"), s.recentList().map { it.uri })
    }

    @Test
    fun reopenKeepsLastPageAndMovesToFront() {
        val s = TamifyLocalStore(tmp.newFile("s.json"))
        s.recordOpen("a", "A", 10)
        s.recordOpen("b", "B", 5)
        s.setLastPage("a", 7)
        s.recordOpen("a", "A", 10)
        assertEquals("a", s.recentList()[0].uri)
        assertEquals(7, s.recentList()[0].lastPage)
    }

    @Test
    fun bookmarksToggleAndPersist() {
        val f = tmp.newFile("s.json")
        val s = TamifyLocalStore(f)
        assertTrue(s.toggleBookmark("a", 3))
        assertTrue(s.toggleBookmark("a", 1))
        assertFalse(s.toggleBookmark("a", 3))
        assertEquals(listOf(1), TamifyLocalStore(f).bookmarkList("a"))
    }

    @Test
    fun corruptIndexDoesNotCrash() {
        val f = tmp.newFile("s.json")
        f.writeText("{not json")
        assertTrue(TamifyLocalStore(f).recentList().isEmpty())
    }

    @Test
    fun removeRecentAlsoDropsBookmarks() {
        val s = TamifyLocalStore(tmp.newFile("s.json"))
        s.recordOpen("a", "A", 2)
        s.toggleBookmark("a", 1)
        s.removeRecent("a")
        assertTrue(s.recentList().isEmpty())
        assertTrue(s.bookmarkList("a").isEmpty())
    }

    @Test
    fun tamilFilenamesRoundTrip() {
        val f = tmp.newFile("s.json")
        TamifyLocalStore(f).recordOpen("u", "அரசாணை.pdf", 1)
        assertEquals("அரசாணை.pdf", TamifyLocalStore(f).recentList()[0].name)
    }
}
