package com.syncwave.music.ui.navigation

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Test

class ScreenInitializationTest {

    @Test
    fun `accessing Screen Home route before bottomNavDestinations yields zero null entries`() {
        // Mirrors SyncWaveNavHost checking currentRoute == Screen.Home.route
        // prior to SyncWaveBottomBar iterating Screen.bottomNavDestinations.
        val homeRoute = Screen.Home.route
        assertEquals("home", homeRoute)

        val destinations = Screen.bottomNavDestinations
        assertEquals(5, destinations.size)
        destinations.forEach { screen ->
            assertNotNull("Expected non-null Screen in bottomNavDestinations", screen)
            assertFalse("Expected non-blank route", screen.route.isBlank())
        }
        assertEquals(
            listOf("home", "discover", "library", "scheduler", "settings"),
            destinations.map { it.route }
        )
    }
}
