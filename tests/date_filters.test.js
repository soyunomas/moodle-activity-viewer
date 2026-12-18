'use strict';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

if (!process.argv.includes('--timezone-case')) {
    for (const tz of ['Europe/Madrid', 'America/New_York', 'UTC']) {
        test(`Fechas de calendario del visor en ${tz}`, () => {
            const result = spawnSync(process.execPath, [__filename, '--timezone-case'], {
                env: { ...process.env, TZ: tz },
                encoding: 'utf8'
            });
            assert.ifError(result.error);
            assert.equal(result.status, 0, result.stderr);
        });
    }
} else {
    const html = fs.readFileSync('visor_actividad_moodle.html', 'utf8');
    function between(start, end) {
        const first = html.indexOf(start);
        const last = html.indexOf(end, first + start.length);
        assert.ok(first >= 0 && last > first, `No se encontró el bloque: ${start}`);
        return html.slice(first, last);
    }

    // Los controles date del HTML exponen valueAsDate a medianoche UTC.
    class DateInput {
        value = '';
        get valueAsDate() { return this.value ? new Date(this.value + 'T00:00:00Z') : null; }
        set valueAsDate(date) { this.value = date.toISOString().slice(0, 10); }
    }

    const startDateInput = new DateInput();
    const endDateInput = new DateInput();
    const sandbox = vm.createContext({
        startDateInput, endDateInput, updateFilterSummary() {}, areFiltersPopulated: true,
        startTimeFilter: { value: '00:00' }, endTimeFilter: { value: '23:59' },
        userFilterSelect: { value: 'ALL_USERS' }, eventFilterSelect: { value: 'ALL_EVENTS' },
        componentFilterSelect: { value: 'ALL_COMPONENTS' }, contextFilterSelect: { value: 'ALL_CONTEXTS' },
        ipFilterSelect: { selectedOptions: [] }, ipColumnAvailable: false
    });
    const run = script => vm.runInContext(script, sandbox);
    run(between('function setDefaultDates()', 'function setDefaultTimes()'));
    run(between('function parseMoodleDate(dateString)', 'function populateFilterSelects('));
    run(between('function calculateEventsOverTimeData(', 'function calculateActivityByHourData('));
    run(between('function processAndDisplayData(', 'allQuizAttempts = extractQuizAttempts(filteredDataForCharts);') + '}');
    run(`let minDateFromLog, maxDateFromLog, currentPage, filteredDataForCharts;
        const parsedDataCache = [
            { id: 'primero', PARSED_TIME: parseMoodleDate('17/12/26, 13:15:00') },
            { id: 'último', PARSED_TIME: parseMoodleDate('18/12/26, 00:30:00') }
        ];
        const globallyProcessedDataForBaseLists = parsedDataCache;`);
    run(between('if (parsedDataCache.length > 0) {\n                        let minTimestamp', 'initialFilterDates = { start: startDateInput.value'));
    assert.equal(startDateInput.value, '2026-12-17', 'El rango inicial empieza el día local del primer evento');
    assert.equal(endDateInput.value, '2026-12-18', 'El rango inicial termina el día local del último evento');

    const filtered = () => {
        run('processAndDisplayData();');
        return JSON.parse(run('JSON.stringify(filteredDataForCharts.map(row => row.id))'));
    };
    assert.deepEqual(filtered(), ['primero', 'último']);
    const chart = JSON.parse(run(`JSON.stringify(calculateEventsOverTimeData(filteredDataForCharts,
        new Date(2026, 11, 17), new Date(2026, 11, 18, 23, 59, 59, 999)))`));
    assert.deepEqual(chart, { labels: ['2026-12-17', '2026-12-18'], dataValues: [1, 1] });

    startDateInput.value = '2026-12-18';
    assert.deepEqual(filtered(), ['último'], 'Un rango de un día incluye solo los eventos de ese día local');
}
