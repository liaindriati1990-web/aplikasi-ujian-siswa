/**
 * examService.js
 * Layanan untuk menu Atur Ujian (Tata Tertib, Denah SSOT dengan Students, Jadwal Ujian, Jadwal Pengawas, Daftar Hadir).
 */

import { apiRequest } from './apiClient.js';
import { appStore } from '../store/appStore.js';

function updateExamState(key, value) {
  const current = appStore.getState().exam;
  appStore.setState({
    exam: {
      ...current,
      [key]: value
    }
  });
}

function applySeatingResponse(res) {
  const currentState = appStore.getState();
  if (res && !Array.isArray(res) && Array.isArray(res.seating)) {
    appStore.setState({
      students: Array.isArray(res.students) ? res.students : currentState.students,
      exam: {
        ...currentState.exam,
        seating: res.seating
      }
    });
    return res.seating;
  }
  updateExamState('seating', Array.isArray(res) ? res : []);
  return res;
}

function isUnsupportedActionError(err) {
  return Boolean(err && typeof err.message === 'string' && err.message.includes('Action POST tidak dikenali'));
}

export const examService = {
  async saveRules(rules) {
    const saved = await apiRequest('saveRules', { rules });
    updateExamState('rules', saved);
    return saved;
  },

  async saveSeating(seatingPayload) {
    const res = await apiRequest('saveSeating', seatingPayload);
    return applySeatingResponse(res);
  },

  async importSeatingBatch(items, mode = 'merge') {
    try {
      const res = await apiRequest('importSeatingBatch', { items, mode });
      return applySeatingResponse(res);
    } catch (err) {
      if (!isUnsupportedActionError(err)) throw err;
      let seating = appStore.getState().exam.seating || [];
      for (const item of items) {
        const existing = mode === 'replace' ? null : seating.find(d => d.ruang === item.ruang);
        const merged = {
          ...item,
          assignments: { ...(existing?.assignments || {}), ...(item.assignments || {}) }
        };
        const res = await apiRequest('saveSeating', merged);
        seating = applySeatingResponse(res);
      }
      return seating;
    }
  },

  async saveSchedule(schedule) {
    const schedules = await apiRequest('saveSchedule', schedule);
    updateExamState('schedules', schedules);
    return schedules;
  },

  async importSchedules(items, mode = 'merge') {
    try {
      const schedules = await apiRequest('importSchedules', { items, mode });
      updateExamState('schedules', schedules);
      return schedules;
    } catch (err) {
      if (!isUnsupportedActionError(err)) throw err;
      let schedules = appStore.getState().exam.schedules || [];
      if (mode === 'replace') {
        for (const oldItem of [...schedules]) {
          schedules = await apiRequest('deleteSchedule', { id: oldItem.id });
        }
      }
      for (const item of items) {
        schedules = await apiRequest('saveSchedule', item);
      }
      updateExamState('schedules', schedules);
      return schedules;
    }
  },

  async deleteSchedule(id) {
    const schedules = await apiRequest('deleteSchedule', { id });
    updateExamState('schedules', schedules);
    return schedules;
  },

  async saveSupervisor(supervisor) {
    const supervisors = await apiRequest('saveSupervisor', supervisor);
    updateExamState('supervisors', supervisors);
    return supervisors;
  },

  async importSupervisors(items, mode = 'merge') {
    try {
      const supervisors = await apiRequest('importSupervisors', { items, mode });
      updateExamState('supervisors', supervisors);
      return supervisors;
    } catch (err) {
      if (!isUnsupportedActionError(err)) throw err;
      let supervisors = appStore.getState().exam.supervisors || [];
      if (mode === 'replace') {
        for (const oldItem of [...supervisors]) {
          supervisors = await apiRequest('deleteSupervisor', { id: oldItem.id });
        }
      }
      for (const item of items) {
        supervisors = await apiRequest('saveSupervisor', item);
      }
      updateExamState('supervisors', supervisors);
      return supervisors;
    }
  },

  async deleteSupervisor(id) {
    const supervisors = await apiRequest('deleteSupervisor', { id });
    updateExamState('supervisors', supervisors);
    return supervisors;
  },

  async saveSupervisorSchedule(item) {
    const supervisorSchedules = await apiRequest('saveSupervisorSchedule', item);
    updateExamState('supervisorSchedules', supervisorSchedules);
    return supervisorSchedules;
  },

  async importSupervisorSchedules(schedules, newSupervisors = [], mode = 'merge') {
    try {
      const res = await apiRequest('importSupervisorSchedules', { schedules, newSupervisors, mode });
      const current = appStore.getState().exam;
      appStore.setState({
        exam: {
          ...current,
          supervisors: res.supervisors || current.supervisors,
          supervisorSchedules: res.supervisorSchedules || current.supervisorSchedules
        }
      });
      return res;
    } catch (err) {
      if (!isUnsupportedActionError(err)) throw err;
      let supervisors = appStore.getState().exam.supervisors || [];
      for (const ns of newSupervisors) {
        supervisors = await apiRequest('saveSupervisor', ns);
      }
      let supSchedules = appStore.getState().exam.supervisorSchedules || [];
      if (mode === 'replace') {
        for (const oldItem of [...supSchedules]) {
          supSchedules = await apiRequest('deleteSupervisorSchedule', { id: oldItem.id });
        }
      }
      for (const item of schedules) {
        supSchedules = await apiRequest('saveSupervisorSchedule', item);
      }
      const current = appStore.getState().exam;
      appStore.setState({
        exam: {
          ...current,
          supervisors,
          supervisorSchedules: supSchedules
        }
      });
      return { supervisors, supervisorSchedules: supSchedules };
    }
  },

  async deleteSupervisorSchedule(id) {
    const supervisorSchedules = await apiRequest('deleteSupervisorSchedule', { id });
    updateExamState('supervisorSchedules', supervisorSchedules);
    return supervisorSchedules;
  },

  async saveAttendance(payload) {
    const attendance = await apiRequest('saveAttendance', payload);
    updateExamState('attendance', attendance);
    return attendance;
  },

  async importAttendanceBatch(items, mode = 'merge') {
    try {
      const attendance = await apiRequest('importAttendanceBatch', { items, mode });
      updateExamState('attendance', attendance);
      return attendance;
    } catch (err) {
      if (!isUnsupportedActionError(err)) throw err;
      let attendance = mode === 'replace' ? [] : (appStore.getState().exam.attendance || []);
      for (const item of items) {
        attendance = await apiRequest('saveAttendance', item);
      }
      updateExamState('attendance', attendance);
      return attendance;
    }
  }
};
