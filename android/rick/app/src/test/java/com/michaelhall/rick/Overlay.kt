package com.michaelhall.rick

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * A bottom sheet drawn OVER its page the way the real one looks: the page behind, a dimmed scrim, the sheet content at the bottom on the sheet colour.
 * (The real sheet is its own window, which a bitmap of the activity does not include; this draws the same composables in the same arrangement.)
 */
@Composable
internal fun SheetOverPage(page: @Composable () -> Unit, sheet: @Composable () -> Unit) {
    Box(Modifier.fillMaxSize().background(Color(0xFF04080C))) {
        page()
        Box(Modifier.fillMaxSize().background(Color(0x99000000)))
        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(Color(0xFF0B1A24))) { sheet() }
    }
}
