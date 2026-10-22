package com.michaelhall.rick

import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.SemanticsNodeInteractionCollection
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText

/** An exact-text lookup that FAILS when the text is not on screen (a bare lookup never fails, so it proves nothing). */
fun ComposeTestRule.onNodeWithTextExact(text: String): SemanticsNodeInteraction = onNodeWithText(text, substring = false).assertExists("expected the text \"$text\" on screen")
fun ComposeTestRule.onAllNodesWithTextExact(text: String): SemanticsNodeInteractionCollection = onAllNodesWithText(text, substring = false)
