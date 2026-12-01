package com.tamify.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Persists recent documents and page bookmarks in a single JSON index keyed by the original
 * content URI so history survives temporary work-file cleanup and restarts.
 */
class TamifyLocalStore(private val file: File, private val maxRecents: Int = 30) {

    data class Recent(
        val uri: String,
        val name: String,
        val pages: Int,
        val lastOpened: Long,
        val lastPage: Int
    )

    private var recents = mutableListOf<Recent>()
    private var bookmarks = mutableMapOf<String, MutableSet<Int>>()

    init {
        load()
    }

    @Synchronized
    fun recordOpen(uri: String, name: String, pages: Int, now: Long = System.currentTimeMillis()) {
        val prev = recents.firstOrNull { it.uri == uri }
        recents.removeAll { it.uri == uri }
        recents.add(0, Recent(uri, name, pages, now, prev?.lastPage ?: 1))
        while (recents.size > maxRecents) recents.removeAt(recents.lastIndex)
        save()
    }

    @Synchronized
    fun setLastPage(uri: String, page: Int) {
        val i = recents.indexOfFirst { it.uri == uri }
        if (i < 0) return
        recents[i] = recents[i].copy(lastPage = page)
        save()
    }

    @Synchronized
    fun removeRecent(uri: String) {
        recents.removeAll { it.uri == uri }
        bookmarks.remove(uri)
        save()
    }

    @Synchronized
    fun recentList(): List<Recent> = recents.toList()

    /** Returns true when [page] is bookmarked after toggling. */
    @Synchronized
    fun toggleBookmark(uri: String, page: Int): Boolean {
        val set = bookmarks.getOrPut(uri) { sortedSetOf() }
        val added = if (set.remove(page)) false else { set.add(page); true }
        save()
        return added
    }

    @Synchronized
    fun bookmarkList(uri: String): List<Int> = bookmarks[uri]?.sorted() ?: emptyList()

    @Synchronized
    fun toJson(): String = JSONObject().apply {
        put("recents", JSONArray().also { arr ->
            recents.forEach {
                arr.put(
                    JSONObject()
                        .put("uri", it.uri)
                        .put("name", it.name)
                        .put("pages", it.pages)
                        .put("lastOpened", it.lastOpened)
                        .put("lastPage", it.lastPage)
                )
            }
        })
        put("bookmarks", JSONObject().also { obj ->
            bookmarks.forEach { (k, v) -> obj.put(k, JSONArray(v.sorted())) }
        })
    }.toString()

    private fun save() {
        file.parentFile?.mkdirs()
        val json = toJson()
        val tmp = File(file.parentFile, "${file.name}.tmp")
        tmp.writeText(json)
        if (!tmp.renameTo(file)) {
            file.writeText(json)
            tmp.delete()
        }
    }

    private fun load() {
        if (!file.exists()) return
        try {
            val o = JSONObject(file.readText())
            o.optJSONArray("recents")?.let { a ->
                for (i in 0 until a.length()) {
                    val item = a.getJSONObject(i)
                    recents.add(
                        Recent(
                            item.getString("uri"),
                            item.getString("name"),
                            item.getInt("pages"),
                            item.getLong("lastOpened"),
                            item.optInt("lastPage", 1)
                        )
                    )
                }
            }
            o.optJSONObject("bookmarks")?.let { b ->
                b.keys().forEach { k ->
                    val arr = b.getJSONArray(k)
                    bookmarks[k] = sortedSetOf<Int>().also { s ->
                        for (i in 0 until arr.length()) s.add(arr.getInt(i))
                    }
                }
            }
        } catch (_: Exception) {
            recents.clear()
            bookmarks.clear()
        }
    }
}
