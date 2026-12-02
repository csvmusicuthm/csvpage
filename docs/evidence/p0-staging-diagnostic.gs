/** Temporary editor-only diagnostic. No publication or credentials. */
function repairPhase0DummyFileId() {
  PropertiesService.getScriptProperties().setProperty('TEST_DUMMY_JPEG_FILE_ID', '1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf');
  return diagnosePhase0Staging();
}
function diagnosePhase0Staging() {
  var stage = 'config', result = { diagnostic: 'P0-STAGING-01', checks: {} };
  try {
    var p = PropertiesService.getScriptProperties();
    var folderId = p.getProperty('TEST_PHOTO_STAGING_FOLDER_ID');
    var fileId = p.getProperty('TEST_DUMMY_JPEG_FILE_ID');
    result.checks.folder_id_matches = folderId === '1PVWxjmLa9nrRgX__GuCj0jFZjSvrLWTl';
    result.checks.file_id_matches = fileId === '1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf';
    if (!result.checks.folder_id_matches || !result.checks.file_id_matches) {
      result.code = 'CONFIG_ID_MISMATCH';
    } else {
      stage = 'folder-open'; var folder = DriveApp.getFolderById(folderId);
      stage = 'folder-sharing'; result.checks.folder_private = folder.getSharingAccess() === DriveApp.Access.PRIVATE;
      stage = 'file-open'; var file = DriveApp.getFileById(fileId);
      stage = 'file-sharing'; result.checks.file_private = file.getSharingAccess() === DriveApp.Access.PRIVATE;
      stage = 'file-trash'; result.checks.file_not_trashed = !file.isTrashed();
      stage = 'file-parents'; var parents = file.getParents(), count = 0, match = false;
      while (parents.hasNext()) { count++; match = parents.next().getId() === folderId || match; }
      result.checks.single_expected_parent = count === 1 && match;
      stage = 'file-type'; result.checks.jpeg = file.getMimeType() === 'image/jpeg';
      stage = 'file-size'; result.checks.within_size_limit = file.getSize() <= 2500000;
      stage = 'file-bytes'; var bytes = file.getBlob().getBytes();
      stage = 'jpeg-parse'; var dimensions = publisherJpegSize_(bytes);
      result.checks.expected_dimensions = dimensions.width === 1600 && dimensions.height === 900;
      result.code = Object.keys(result.checks).every(function (k) { return result.checks[k] === true; }) ? 'ALL_CHECKS_PASS' : 'CHECK_FAILED';
    }
  } catch (_) {
    result.code = 'SERVICE_EXCEPTION_REDACTED';
  }
  result.stage = stage;
  console.log(JSON.stringify(result));
  return result;
}
