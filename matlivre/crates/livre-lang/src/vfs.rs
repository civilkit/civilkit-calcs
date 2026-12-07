//! File access for the engine. Native builds use the real disk (std::fs). In the browser (wasm32) there is no disk, so the
//! same calls work on an in-memory file system the host fills before a run (`put_file`) and reads back after (`take_files`).

#[cfg(not(target_arch = "wasm32"))]
pub use std::fs::*;

#[cfg(not(target_arch = "wasm32"))]
pub trait PathExt {
    fn vexists(&self) -> bool;
    fn vis_file(&self) -> bool;
    fn vis_dir(&self) -> bool;
}
#[cfg(not(target_arch = "wasm32"))]
impl<T: AsRef<std::path::Path> + ?Sized> PathExt for T {
    fn vexists(&self) -> bool { self.as_ref().exists() }
    fn vis_file(&self) -> bool { self.as_ref().is_file() }
    fn vis_dir(&self) -> bool { self.as_ref().is_dir() }
}

#[cfg(target_arch = "wasm32")]
pub use mem::*;

#[cfg(target_arch = "wasm32")]
mod mem {
    use std::cell::RefCell;
    use std::collections::{BTreeMap, BTreeSet};
    use std::ffi::OsString;
    use std::io::{self, Read, Seek, SeekFrom, Write};
    use std::path::{Path, PathBuf};
    use std::time::SystemTime;

    #[derive(Default)]
    struct Fs {
        files: BTreeMap<String, Vec<u8>>,
        dirs: BTreeSet<String>,
    }
    thread_local! { static FS: RefCell<Fs> = RefCell::new(Fs::default()); }

    /// A path as a normalised key: relative to the root, no "." or "..", forward slashes, no leading or trailing slash.
    fn key(p: &Path) -> String {
        let mut out: Vec<&str> = Vec::new();
        let s = p.to_string_lossy().replace('\\', "/");
        let owned = s.clone();
        for part in owned.split('/') {
            match part {
                "" | "." => {}
                ".." => { out.pop(); }
                x => out.push(x),
            }
        }
        let _ = s;
        out.join("/")
    }
    fn parent_of(k: &str) -> Option<&str> { if k.is_empty() { None } else { Some(k.rfind('/').map(|i| &k[..i]).unwrap_or("")) } }
    fn not_found() -> io::Error { io::Error::new(io::ErrorKind::NotFound, "No such file or directory") }

    fn ensure_dirs(fs: &mut Fs, k: &str) {
        let mut cur = String::new();
        for part in k.split('/').filter(|p| !p.is_empty()) {
            if !cur.is_empty() { cur.push('/'); }
            cur.push_str(part);
            fs.dirs.insert(cur.clone());
        }
    }

    /// Host side: adds (or replaces) a file.
    pub fn put_file(path: &str, data: Vec<u8>) {
        FS.with(|f| {
            let mut f = f.borrow_mut();
            let k = key(Path::new(path));
            if let Some(p) = parent_of(&k) { ensure_dirs(&mut f, p); }
            f.files.insert(k, data);
        });
    }
    /// Host side: every file now in the file system, as (path, bytes).
    pub fn take_files() -> Vec<(String, Vec<u8>)> { FS.with(|f| f.borrow().files.iter().map(|(k, v)| (k.clone(), v.clone())).collect()) }
    pub fn clear_files() { FS.with(|f| *f.borrow_mut() = Fs::default()); }

    pub fn read(p: impl AsRef<Path>) -> io::Result<Vec<u8>> { FS.with(|f| f.borrow().files.get(&key(p.as_ref())).cloned().ok_or_else(not_found)) }
    pub fn read_to_string(p: impl AsRef<Path>) -> io::Result<String> {
        String::from_utf8(read(p)?).map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "stream did not contain valid UTF-8"))
    }
    pub fn write(p: impl AsRef<Path>, data: impl AsRef<[u8]>) -> io::Result<()> {
        FS.with(|f| {
            let mut f = f.borrow_mut();
            let k = key(p.as_ref());
            if k.is_empty() || f.dirs.contains(&k) { return Err(io::Error::new(io::ErrorKind::Other, "Is a directory")); }
            if let Some(par) = parent_of(&k) { if !par.is_empty() && !f.dirs.contains(par) { return Err(not_found()); } }
            f.files.insert(k, data.as_ref().to_vec());
            Ok(())
        })
    }
    pub fn create_dir_all(p: impl AsRef<Path>) -> io::Result<()> { FS.with(|f| { ensure_dirs(&mut f.borrow_mut(), &key(p.as_ref())); Ok(()) }) }
    pub fn create_dir(p: impl AsRef<Path>) -> io::Result<()> { create_dir_all(p) }
    pub fn remove_file(p: impl AsRef<Path>) -> io::Result<()> {
        FS.with(|f| f.borrow_mut().files.remove(&key(p.as_ref())).map(|_| ()).ok_or_else(not_found))
    }
    pub fn remove_dir(p: impl AsRef<Path>) -> io::Result<()> {
        FS.with(|f| {
            let mut f = f.borrow_mut();
            let k = key(p.as_ref());
            let pre = format!("{k}/");
            if f.files.keys().any(|x| x.starts_with(&pre)) || f.dirs.iter().any(|x| x.starts_with(&pre)) { return Err(io::Error::new(io::ErrorKind::Other, "Directory not empty")); }
            if f.dirs.remove(&k) { Ok(()) } else { Err(not_found()) }
        })
    }
    pub fn remove_dir_all(p: impl AsRef<Path>) -> io::Result<()> {
        FS.with(|f| {
            let mut f = f.borrow_mut();
            let k = key(p.as_ref());
            let pre = format!("{k}/");
            f.files.retain(|x, _| !x.starts_with(&pre));
            f.dirs.retain(|x| x != &k && !x.starts_with(&pre));
            Ok(())
        })
    }
    pub fn rename(a: impl AsRef<Path>, b: impl AsRef<Path>) -> io::Result<()> {
        let data = read(a.as_ref())?;
        write(b, data)?;
        remove_file(a)
    }
    pub fn copy(a: impl AsRef<Path>, b: impl AsRef<Path>) -> io::Result<u64> {
        let data = read(a)?;
        let n = data.len() as u64;
        write(b, data)?;
        Ok(n)
    }
    pub fn canonicalize(p: impl AsRef<Path>) -> io::Result<PathBuf> {
        let k = key(p.as_ref());
        if k.is_empty() || exists_key(&k) { Ok(PathBuf::from(format!("/{k}"))) } else { Err(not_found()) }
    }
    fn exists_key(k: &str) -> bool { FS.with(|f| { let f = f.borrow(); k.is_empty() || f.files.contains_key(k) || f.dirs.contains(k) }) }

    pub trait PathExt {
        fn vexists(&self) -> bool;
        fn vis_file(&self) -> bool;
        fn vis_dir(&self) -> bool;
    }
    impl<T: AsRef<Path> + ?Sized> PathExt for T {
        fn vexists(&self) -> bool { exists_key(&key(self.as_ref())) }
        fn vis_file(&self) -> bool { FS.with(|f| f.borrow().files.contains_key(&key(self.as_ref()))) }
        fn vis_dir(&self) -> bool { let k = key(self.as_ref()); FS.with(|f| k.is_empty() || f.borrow().dirs.contains(&k)) }
    }

    #[derive(Clone, Copy)]
    pub struct FileType { dir: bool }
    impl FileType {
        pub fn is_dir(&self) -> bool { self.dir }
        pub fn is_file(&self) -> bool { !self.dir }
        pub fn is_symlink(&self) -> bool { false }
    }
    #[derive(Clone)]
    pub struct Metadata { dir: bool, len: u64 }
    impl Metadata {
        pub fn is_dir(&self) -> bool { self.dir }
        pub fn is_file(&self) -> bool { !self.dir }
        pub fn len(&self) -> u64 { self.len }
        pub fn file_type(&self) -> FileType { FileType { dir: self.dir } }
        pub fn permissions(&self) -> Permissions { Permissions }
        pub fn modified(&self) -> io::Result<SystemTime> { Ok(SystemTime::UNIX_EPOCH) }
    }
    #[derive(Clone)]
    pub struct Permissions;
    impl Permissions {
        pub fn set_readonly(&mut self, _v: bool) {}
        pub fn readonly(&self) -> bool { false }
    }
    pub fn set_permissions(p: impl AsRef<Path>, _perm: Permissions) -> io::Result<()> { metadata(p).map(|_| ()) }
    pub fn metadata(p: impl AsRef<Path>) -> io::Result<Metadata> {
        let k = key(p.as_ref());
        FS.with(|f| {
            let f = f.borrow();
            if let Some(d) = f.files.get(&k) { Ok(Metadata { dir: false, len: d.len() as u64 }) }
            else if k.is_empty() || f.dirs.contains(&k) { Ok(Metadata { dir: true, len: 0 }) }
            else { Err(not_found()) }
        })
    }

    pub struct DirEntry { name: String, dir: bool, len: u64, full: String }
    impl DirEntry {
        pub fn file_name(&self) -> OsString { OsString::from(&self.name) }
        pub fn path(&self) -> PathBuf { PathBuf::from(&self.full) }
        pub fn file_type(&self) -> io::Result<FileType> { Ok(FileType { dir: self.dir }) }
        pub fn metadata(&self) -> io::Result<Metadata> { Ok(Metadata { dir: self.dir, len: self.len }) }
    }
    pub struct ReadDir(std::vec::IntoIter<DirEntry>);
    impl Iterator for ReadDir { type Item = io::Result<DirEntry>; fn next(&mut self) -> Option<Self::Item> { self.0.next().map(Ok) } }
    pub fn read_dir(p: impl AsRef<Path>) -> io::Result<ReadDir> {
        let orig = p.as_ref().to_path_buf();
        let k = key(&orig);
        FS.with(|f| {
            let f = f.borrow();
            if !(k.is_empty() || f.dirs.contains(&k)) { return Err(not_found()); }
            let mut out = Vec::new();
            let direct = |x: &str| parent_of(x) == Some(k.as_str()) && !x.is_empty();
            for d in f.dirs.iter().filter(|d| direct(d)) {
                let name = d.rsplit('/').next().unwrap_or(d).to_string();
                out.push(DirEntry { full: orig.join(&name).to_string_lossy().into_owned(), name, dir: true, len: 0 });
            }
            for (x, v) in f.files.iter().filter(|(x, _)| direct(x)) {
                let name = x.rsplit('/').next().unwrap_or(x).to_string();
                out.push(DirEntry { full: orig.join(&name).to_string_lossy().into_owned(), name, dir: false, len: v.len() as u64 });
            }
            Ok(ReadDir(out.into_iter()))
        })
    }

    pub struct File { path: String, buf: Vec<u8>, pos: usize, writable: bool, append: bool, dirty: bool }
    impl File {
        pub fn open(p: impl AsRef<Path>) -> io::Result<File> {
            let k = key(p.as_ref());
            let buf = FS.with(|f| f.borrow().files.get(&k).cloned()).ok_or_else(not_found)?;
            Ok(File { path: k, buf, pos: 0, writable: false, append: false, dirty: false })
        }
        pub fn create(p: impl AsRef<Path>) -> io::Result<File> { OpenOptions::new().write(true).create(true).truncate(true).open(p) }
        pub fn metadata(&self) -> io::Result<Metadata> { Ok(Metadata { dir: false, len: self.buf.len() as u64 }) }
        pub fn sync_all(&self) -> io::Result<()> { Ok(()) }
    }
    impl Read for File {
        fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
            let n = out.len().min(self.buf.len().saturating_sub(self.pos));
            out[..n].copy_from_slice(&self.buf[self.pos..self.pos + n]);
            self.pos += n;
            Ok(n)
        }
    }
    impl Write for File {
        fn write(&mut self, data: &[u8]) -> io::Result<usize> {
            if !self.writable { return Err(io::Error::new(io::ErrorKind::PermissionDenied, "file not opened for writing")); }
            if self.append { self.pos = self.buf.len(); }
            let end = self.pos + data.len();
            if end > self.buf.len() { self.buf.resize(end, 0); }
            self.buf[self.pos..end].copy_from_slice(data);
            self.pos = end;
            self.dirty = true;
            Ok(data.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            if self.dirty {
                let (k, b) = (self.path.clone(), self.buf.clone());
                FS.with(|f| { f.borrow_mut().files.insert(k, b); });
                self.dirty = false;
            }
            Ok(())
        }
    }
    impl Seek for File {
        fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
            let np = match to {
                SeekFrom::Start(n) => n as i64,
                SeekFrom::End(n) => self.buf.len() as i64 + n,
                SeekFrom::Current(n) => self.pos as i64 + n,
            };
            if np < 0 { return Err(io::Error::new(io::ErrorKind::InvalidInput, "seek before start")); }
            self.pos = np as usize;
            Ok(self.pos as u64)
        }
    }
    impl Drop for File { fn drop(&mut self) { let _ = Write::flush(self); } }

    #[derive(Clone, Default)]
    pub struct OpenOptions { read: bool, write: bool, append: bool, create: bool, truncate: bool }
    impl OpenOptions {
        pub fn new() -> Self { Self::default() }
        pub fn read(&mut self, v: bool) -> &mut Self { self.read = v; self }
        pub fn write(&mut self, v: bool) -> &mut Self { self.write = v; self }
        pub fn append(&mut self, v: bool) -> &mut Self { self.append = v; self }
        pub fn create(&mut self, v: bool) -> &mut Self { self.create = v; self }
        pub fn truncate(&mut self, v: bool) -> &mut Self { self.truncate = v; self }
        pub fn open(&self, p: impl AsRef<Path>) -> io::Result<File> {
            let k = key(p.as_ref());
            let existing = FS.with(|f| f.borrow().files.get(&k).cloned());
            let writing = self.write || self.append;
            let mut buf = match existing {
                Some(b) => b,
                None if writing && self.create => {
                    if let Some(par) = parent_of(&k) {
                        if !par.is_empty() && !FS.with(|f| f.borrow().dirs.contains(par)) { return Err(not_found()); }
                    }
                    FS.with(|f| { f.borrow_mut().files.insert(k.clone(), Vec::new()); });
                    Vec::new()
                }
                None => return Err(not_found()),
            };
            if writing && self.truncate { buf.clear(); FS.with(|f| { f.borrow_mut().files.insert(k.clone(), Vec::new()); }); }
            Ok(File { path: k, buf, pos: 0, writable: writing, append: self.append, dirty: false })
        }
    }
}
