package com.syncwave.music.ui.components

import androidx.compose.foundation.background
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlaylistAdd
import androidx.compose.material.icons.filled.QueueMusic
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.syncwave.music.ui.theme.AccentPink
import com.syncwave.music.ui.theme.CardBackgroundDark
import com.syncwave.music.ui.theme.PrimaryPurple
import com.syncwave.music.ui.theme.TextPrimaryDark

/**
 * Standardized five-option playlist three-dot overflow menu:
 * 1. Play Now
 * 2. Play Next
 * 3. Add to Queue
 * 4. Add to Liked Songs
 * 5. Share
 */
@Composable
fun PlaylistOptionsMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    onPlayNow: () -> Unit,
    onPlayNext: () -> Unit,
    onAddToQueue: () -> Unit,
    onAddToLikedSongs: () -> Unit,
    onShare: () -> Unit
) {
    DropdownMenu(
        expanded = expanded,
        onDismissRequest = onDismiss,
        modifier = Modifier.background(CardBackgroundDark)
    ) {
        DropdownMenuItem(
            text = { Text("Play Now", color = TextPrimaryDark) },
            leadingIcon = { Icon(Icons.Default.PlayArrow, contentDescription = null, tint = PrimaryPurple) },
            onClick = {
                onDismiss()
                onPlayNow()
            }
        )
        DropdownMenuItem(
            text = { Text("Play Next", color = TextPrimaryDark) },
            leadingIcon = { Icon(Icons.Default.PlaylistAdd, contentDescription = null, tint = TextPrimaryDark) },
            onClick = {
                onDismiss()
                onPlayNext()
            }
        )
        DropdownMenuItem(
            text = { Text("Add to Queue", color = TextPrimaryDark) },
            leadingIcon = { Icon(Icons.Default.QueueMusic, contentDescription = null, tint = TextPrimaryDark) },
            onClick = {
                onDismiss()
                onAddToQueue()
            }
        )
        DropdownMenuItem(
            text = { Text("Add to Liked Songs", color = TextPrimaryDark) },
            leadingIcon = { Icon(Icons.Default.Favorite, contentDescription = null, tint = AccentPink) },
            onClick = {
                onDismiss()
                onAddToLikedSongs()
            }
        )
        DropdownMenuItem(
            text = { Text("Share", color = TextPrimaryDark) },
            leadingIcon = { Icon(Icons.Default.Share, contentDescription = null, tint = TextPrimaryDark) },
            onClick = {
                onDismiss()
                onShare()
            }
        )
    }
}
