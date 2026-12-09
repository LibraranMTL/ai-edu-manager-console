package com.qxmatrix.edumanager.standalone

import androidx.work.NetworkType
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], manifest = Config.NONE)
class ReportWorkConstraintsTest {
    @Test fun automaticReportConstraintsHonorBothUserSwitchesAndResourceGuards() {
        for (wifi in listOf(false,true)) for (charging in listOf(false,true)) {
            val constraints=AutoDigestSettingsStore.workConstraints(AutoDigestSettings(wifiOnly=wifi,chargingOnly=charging))
            assertEquals(if(wifi)NetworkType.UNMETERED else NetworkType.CONNECTED,constraints.requiredNetworkType)
            assertEquals(charging,constraints.requiresCharging())
            assertTrue(constraints.requiresBatteryNotLow())
            assertTrue(constraints.requiresStorageNotLow())
        }
    }
}
