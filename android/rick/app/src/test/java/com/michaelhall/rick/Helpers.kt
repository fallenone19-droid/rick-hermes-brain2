package com.michaelhall.rick

import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.SemanticsNodeInteractionCollection
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText

fun ComposeTestRule.onNodeWithTextExact(text: String): SemanticsNodeInteraction = onNodeWithText(text, substring = false)
fun ComposeTestRule.onAllNodesWithTextExact(text: String): SemanticsNodeInteractionCollection = onAllNodesWithText(text, substring = false)
